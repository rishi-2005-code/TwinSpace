"""Fit monocular inverse depth to SfM observations, then refine using neighboring photos."""

from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
from scipy.spatial import Delaunay, QhullError, cKDTree

from .alignment import Frame, Report, Scene
from .depth import Depth


@dataclass
class View:
    frame: Frame
    rgb: np.ndarray
    depth: np.ndarray
    valid: np.ndarray
    K: np.ndarray
    gray: np.ndarray

    def project(self, xyz: np.ndarray):
        pts = xyz @ self.frame.R.astype("f").T + self.frame.t.astype("f")
        u, v, z = (pts @ self.K.T).T
        return u / z.clip(1e-6), v / z.clip(1e-6), z


def select_views(scene: Scene, limit=24):
    """Greedily cover tracks without running dense inference on redundant frames."""
    frames = scene.frames
    if len(frames) <= limit:
        return frames
    count = np.zeros(len(scene.points), dtype=np.int32)
    pool = frames.copy()
    keep = []
    for _ in range(limit):
        # Reward revisits from distinct directions as well as unobserved areas.
        def value(frame):
            d = min((np.linalg.norm(frame.center - f.center) for f in keep), default=1)
            return float(np.sum(1 / (1.0 + count[frame.tracks]) ** 2)) * (0.5 + min(d, 1))

        chosen = max(pool, key=value)
        pool = [f for f in pool if f.id != chosen.id]
        keep.append(chosen)
        count[chosen.tracks] += 1
    return sorted(keep, key=lambda f: f.id)


def fit_disparity(pred, uv, z):
    """Robust global scale/shift plus spatially varying corrections at measured tracks."""
    h, w = pred.shape
    x, y = np.rint(uv).astype(int).T
    A = np.c_[pred[y, x], np.ones(len(x))]
    b = 1 / z
    coeff = np.linalg.lstsq(A, b, rcond=None)[0]
    for _ in range(5):
        residual = b - A @ coeff
        spread = max(np.median(abs(residual)) * 1.4826, 0.012 * np.median(b))
        weights = 1 / np.sqrt(1 + (residual / (2 * spread)) ** 2)
        coeff = np.linalg.lstsq(A * weights[:, None], b * weights, rcond=None)[0]
    if coeff[0] < 0:
        coeff = np.array([0, np.median(b)])
    base = pred * coeff[0] + coeff[1]
    residual = b - A @ coeff
    keep = np.abs(residual) < max(spread * 5, 0.12 * np.median(b))
    coords, offsets = uv[keep], residual[keep]
    grid = np.indices((h, w), dtype="f")[::-1].reshape(2, -1).T
    dist, nearest = cKDTree(coords).query(grid, k=1)
    correction = offsets[nearest].copy()
    inside = np.zeros(len(grid), dtype=bool)
    try:
        tri = Delaunay(coords)
        simplex = tri.find_simplex(grid)
        inside = simplex >= 0
        f = simplex[inside]
        a = tri.transform[f]
        bary = np.einsum("ijk,ik->ij", a[:, :2, :], grid[inside] - a[:, 2, :])
        weights = np.c_[bary, 1 - bary.sum(1)]
        correction[inside] = (offsets[tri.simplices[f]] * weights).sum(1)
    except QhullError:
        pass
    correction *= np.exp(-np.maximum(0, dist / max(h, w) - 0.035) * 13)
    inv = base + cv2.GaussianBlur(correction.reshape(h, w), (0, 0), 1.45)
    low, high = np.percentile(b, [0.5, 99.5])
    valid = (inv > low * 0.68) & (inv < high * 1.4)
    valid &= dist.reshape(h, w) < np.where(inside.reshape(h, w), 0.19, 0.07) * max(h, w)
    return np.asarray(1 / np.clip(inv, low * 0.55, high * 1.55), dtype="f"), valid


def estimate(root: Path, frame: Frame, points, depth: Depth, edge: int) -> View | None:
    rgb, K = frame.pixels(root, edge)
    h, w = rgb.shape[:2]
    observed = points[frame.tracks] @ frame.R.T + frame.t
    uvz = observed @ K.T
    uv = uvz[:, :2] / uvz[:, 2:].clip(1e-6)
    keep = np.all((uv >= 1) & (uv < [w - 1, h - 1]), axis=1) & (observed[:, 2] > 0)
    if keep.sum() < 15:
        return None
    z, valid = fit_disparity(depth(rgb, edge=476), uv[keep], observed[keep, 2])
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype("f") / 255.0
    valid &= gray > 0.007
    # A flat backdrop extrapolated beyond the subject can leave spurious sheets.
    # Require several matching borders, a connected region and very little texture.
    border = np.concatenate((rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]))
    median = np.median(border, axis=0)
    if np.mean(np.max(abs(border - median), axis=1) < 12) > 0.65:
        plain = (np.max(abs(rgb - median), axis=2) < 14).astype("uint8")
        smooth = np.abs(cv2.Laplacian(gray, cv2.CV_32F)) < 0.023
        _, labels = cv2.connectedComponents(plain * smooth)
        outside = np.unique(np.concatenate((labels[0], labels[-1], labels[:, 0], labels[:, -1])))
        mask = np.isin(labels, outside[outside != 0])
        if 0.12 < mask.mean() < 0.8:
            valid &= cv2.dilate(mask.astype("uint8"), np.ones((3, 3), "uint8")) == 0
    return View(frame, rgb, z, valid, K, gray)


def _mean(x):
    return cv2.boxFilter(x, cv2.CV_32F, (7, 7))


def refine(ref: View, sources: list[View]):
    """Confidence-gated plane sweep around an aligned prior using local NCC.

    Reject textureless regions and inconsistent matches. Use per-pixel offsets in
    inverse depth, where image disparity is approximately linear.
    """
    h, w = ref.gray.shape
    y, x = np.indices((h, w), dtype="f")
    mean = _mean(ref.gray)
    variance = np.maximum(0, _mean(ref.gray**2) - mean**2)
    best = np.zeros((h, w), "f")
    winner = np.zeros_like(best)
    projected = []
    for src in sources:
        rel = src.frame.R @ ref.frame.R.T
        mat = (src.K @ rel @ np.linalg.inv(ref.K)).astype("f")
        t = (src.K @ (src.frame.t - rel @ ref.frame.t)).astype("f")
        rays = mat[:, 0, None, None] * x + mat[:, 1, None, None] * y + mat[:, 2, None, None]
        projected.append((src.gray, rays, t))
    if not projected:
        return
    for delta in (0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6):
        inv = (1 + delta * 0.007) / ref.depth
        scores = []
        for gray, (u, v, s), t in projected:
            denominator = np.maximum(s + t[2] * inv, 0.01)
            mapped = cv2.remap(
                gray, (u + t[0] * inv) / denominator, (v + t[1] * inv) / denominator, cv2.INTER_LINEAR
            )
            avg = _mean(mapped)
            covariance = _mean(mapped * ref.gray) - mean * avg
            var2 = np.maximum(0, _mean(mapped**2) - avg**2)
            scores.append(covariance / np.sqrt(variance * var2 + 1e-8))
        score = (np.max(scores, axis=0) * 0.65 + np.mean(scores, axis=0) * 0.35) - 0.015 * abs(delta)
        improved = score > best
        winner[improved] = delta
        best[improved] = score[improved]
    weight = np.clip((best - 0.52) * 3.0, 0, 1)
    correction = cv2.GaussianBlur(winner * weight, (7, 7), 1.3)
    ref.depth /= 1 + correction * 0.007


def build_views(root: Path, scene: Scene, model: Depth, report: Report) -> list[View]:
    frames = select_views(scene)
    views = []
    for i, frame in enumerate(frames):
        report(38 + int(29 * i / len(frames)), f"Estimating depth · {i + 1} of {len(frames)}")
        view = estimate(root, frame, scene.points, model, 532)
        if view is not None:
            views.append(view)
    for i, view in enumerate(views):
        report(67 + int(11 * i / len(views)), f"Comparing surfaces · {i + 1} of {len(views)}")
        related = []
        for other in views:
            if other.frame.id == view.frame.id:
                continue
            shared = np.intersect1d(other.frame.tracks, view.frame.tracks, assume_unique=True)
            if len(shared) < 12:
                continue
            a = view.frame.center - scene.points[shared]
            b = other.frame.center - scene.points[shared]
            angles = np.arccos(
                np.clip((a * b).sum(1) / np.linalg.norm(a, axis=1) / np.linalg.norm(b, axis=1), -1, 1)
            )
            angle = np.median(angles)
            score = len(shared) * np.exp(-abs(angle - 0.15) * 4)
            related.append((score, other))
        related.sort(key=lambda pair: -pair[0])
        refine(view, [pair[1] for pair in related[:2]])
    return views
