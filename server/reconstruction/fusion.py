"""CPU truncated signed distance fusion and photo projection for posed views."""

from pathlib import Path

import numpy as np
from scipy import ndimage, sparse
from skimage.measure import marching_cubes

from .alignment import Report, Scene
from .estimation import View
from .formats import Surface


class SparseCoverage(Exception):
    """Too little common geometry for a fused surface."""


def _volume(scene: Scene, rotation: np.ndarray, views: list[View], report: Report):
    world = scene.points @ rotation.T
    low, q1, q2, high = np.percentile(world, [0.6, 4, 96, 99.4], axis=0)
    padding = np.max(q2 - q1)
    if padding < 1e-5 or not np.isfinite(padding):
        raise SparseCoverage
    low = np.maximum(low - padding * 0.045, q1 - padding * 0.17)
    high = np.minimum(high + padding * 0.045, q2 + padding * 0.17)
    size = high - low
    unit = max(np.max(size) / 310, (np.prod(size) / 8_200_000) ** (1 / 3))
    dims = np.ceil(size / unit).astype(int)
    if np.min(dims) < 4:
        raise SparseCoverage
    total = np.zeros(dims, "f")
    weights = np.zeros(dims, "f")
    support = np.zeros(dims, np.uint8)
    a, b, c = np.ogrid[: dims[0], : dims[1], : dims[2]]
    a, b, c = (d.astype("f") for d in (a, b, c))
    # Index grid is in the upright frame. Project straight to the depth maps.
    for i, view in enumerate(views):
        report(78 + int(10 * i / len(views)), f"Fusing depth maps · {i + 1} of {len(views)}")
        mat = view.K @ view.frame.R @ rotation.T
        t = mat @ low + view.K @ view.frame.t
        mat = (mat * unit).astype("f")
        t = t.astype("f")
        h, w = view.depth.shape
        band = max(4.0 * unit, np.median(view.depth) * 0.022)
        for start in range(0, len(a), 32):
            chunk = slice(start, start + 32)

            def project(row, t=t, mat=mat, chunk=chunk):
                return t[row] + mat[row, 0] * a[chunk] + mat[row, 1] * b + mat[row, 2] * c

            z = project(2)
            denom = np.maximum(z, 1.0e-6)
            x = np.rint(project(0) / denom).astype(np.int32)
            y = np.rint(project(1) / denom).astype(np.int32)
            inside = (z > 0) & (x >= 1) & (x < w - 1) & (y >= 1) & (y < h - 1)
            if not inside.any():
                continue
            x = np.clip(x, 0, w - 1)
            y = np.clip(y, 0, h - 1)
            d = (view.depth[y, x] - z) / band
            valid = inside & view.valid[y, x] & (d >= -1.0)
            weight = np.where(valid, 1 / (1 + np.maximum(0, d - 1) * 2), 0)
            total[chunk] += np.clip(d, -1, 1) * weight
            weights[chunk] += weight
            support[chunk] += (valid & (d <= 1)).astype("u1")
    known = (support > 0) & (weights > 0.6)
    if known.sum() < 300:
        raise SparseCoverage
    # Exclude interfaces against unobserved voxels, which would form false backs.
    weighted = ndimage.gaussian_filter(total, sigma=0.68)
    weight = ndimage.gaussian_filter(weights, sigma=0.68)
    field = np.where(weight > 0.05, weighted / np.maximum(weight, 1e-6), 1)
    if field.min() >= 0 or field.max() <= 0:
        raise SparseCoverage
    try:
        vertices, faces, _, _ = marching_cubes(
            field, 0, gradient_direction="ascent", mask=known, allow_degenerate=False
        )
    except (ValueError, RuntimeError) as exc:
        raise SparseCoverage from exc
    valid = ndimage.map_coordinates(known.astype("f"), vertices.T, order=1) > 0.78
    return (vertices * unit + low).astype("f"), faces[valid[faces].all(1)], unit


def _tidy(verts, faces):
    if len(faces) < 140:
        raise SparseCoverage
    i, j = faces.reshape(-1), faces[:, [1, 2, 0]].reshape(-1)
    graph = sparse.csr_matrix((np.ones(len(i), "f"), (i, j)), shape=(len(verts), len(verts)))
    graph = (graph + graph.T).sign()
    _, labels = sparse.csgraph.connected_components(graph, directed=False)
    sizes = np.bincount(labels)
    keep = sizes[labels] >= max(36, 0.03 * sizes.max())
    faces = faces[keep[faces[:, 0]]]
    if len(faces) < 100:
        raise SparseCoverage
    graph = sparse.diags(1 / np.maximum(1, np.asarray(graph.sum(axis=1)).ravel())) @ graph
    # Taubin passes tame voxel steps while limiting shrinkage.
    for step in (0.5, -0.525, 0.5, -0.525, 0.5, -0.525):
        verts += step * (graph @ verts - verts)
    index, inv = np.unique(faces, return_inverse=True)
    return verts[index], inv.reshape(-1, 3).astype(np.int32)


def _visibility(views: list[View], verts, faces, unit):
    triangles = verts[faces]
    center = triangles.mean(1)
    normal = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    normal /= np.linalg.norm(normal, axis=1, keepdims=True).clip(1e-10)
    scores = np.zeros((len(faces), len(views)), "f")
    for i, view in enumerate(views):
        u, v, z = view.project(verts)
        h, w = view.depth.shape
        edge = np.minimum(np.minimum(u, w - u), np.minimum(v, h - v))
        border = np.minimum(1, np.maximum(0, (edge - 1) / (0.08 * min(w, h)))) ** 0.5
        x = np.rint(u).astype(int).clip(0, w - 1)
        y = np.rint(v).astype(int).clip(0, h - 1)
        residual = np.abs(view.depth[y, x] - z) / np.maximum(2 * unit, 0.016 * z)
        certainty = (z > 0) * (residual < 4) * border / (1 + residual * residual)
        certainty *= np.where(view.valid[y, x], 1, 0.2)
        direction = view.frame.center.astype("f") - center
        length = np.linalg.norm(direction, axis=1).clip(1e-5)
        facing = np.abs(np.sum(normal * direction, axis=1) / length)
        scores[:, i] = certainty[faces].min(1) * facing**1.6 * view.K[0, 0] / length
    # Encourage neighboring faces to sample the same photo, without assigning
    # faces to cameras which cannot see all three of their corners.
    visible = scores.max(1) > 0.001
    faces = faces[visible]
    scores = scores[visible]
    if len(faces) < 100:
        raise SparseCoverage
    scores /= scores.max(1)[:, None]
    n = len(faces)
    incidence = sparse.csr_matrix(
        (np.ones(n * 3, "f"), (np.arange(n).repeat(3), faces.flatten())), shape=(n, len(verts))
    )
    walk = incidence @ incidence.T
    walk = sparse.diags(1 / np.asarray(walk.sum(axis=1)).ravel()) @ walk
    smoothed = scores.copy()
    for _ in range(5):
        smoothed = walk @ smoothed
    labels = np.argmax(smoothed**2 * np.sqrt(scores), axis=1)
    # Photo visibility cuts can separate small, floating islands.
    _, groups = sparse.csgraph.connected_components(walk, directed=False)
    areas = np.bincount(groups)
    keep = areas[groups] >= max(35, 0.025 * areas.max())
    if keep.sum() < 100:
        raise SparseCoverage
    return faces[keep], labels[keep]


def fuse(root: Path, scene: Scene, views: list[View], rotation: np.ndarray, report: Report):
    if len(views) < 2:
        raise SparseCoverage
    verts, faces, unit = _volume(scene, rotation, views, report)
    report(89, "Cleaning the surface")
    verts, faces = _tidy(verts, faces)
    world = (verts @ rotation).astype("f")
    report(92, "Projecting photo textures")
    faces, labels = _visibility(views, world, faces, unit)
    parts = []
    colors = np.zeros_like(world, dtype=np.uint8)
    for i, view in enumerate(views):
        subset = faces[labels == i]
        if not len(subset):
            continue
        idx, mapped = np.unique(subset, return_inverse=True)
        u, v, _ = view.project(world[idx])
        h, w = view.depth.shape
        tex = np.stack([(u + 0.5) / w, (v + 0.5) / h], axis=1)
        img, _ = view.frame.pixels(root, 1536 if len(views) < 14 else 1152)
        ht, wt = img.shape[:2]
        colors[idx] = img[
            (tex[:, 1] * ht).astype(int).clip(0, ht - 1), (tex[:, 0] * wt).astype(int).clip(0, wt - 1)
        ]
        parts.append(
            Surface(verts[idx], mapped.reshape(-1, 3), tex, img, name=f"Photo {view.frame.id + 1}")
        )
    used = np.unique(faces)
    return parts, verts[used], colors[used]
