"""Photo-to-mesh pipeline. A fallback is always labeled, including in the export."""

import time
from pathlib import Path

import cv2
import numpy as np

from server.config import THREADS

from .alignment import Report, orientation, solve
from .depth import MODEL, Depth
from .estimation import build_views
from .formats import Surface, write_glb, write_ply
from .fusion import SparseCoverage, fuse


def single_surface(root: Path, photo: dict, model: Depth):
    """Back-project relative depth along pixel rays, cutting triangles across occlusions."""
    img = cv2.imread(str(root / "images" / f"{photo['id']:03d}.jpg"))
    rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    h, w = rgb.shape[:2]
    pred = model(rgb, 728)
    scale = min(1, 448 / max(w, h))
    rows, cols = round(h * scale), round(w * scale)
    disparity = cv2.resize(pred, (cols, rows), interpolation=cv2.INTER_AREA)
    lo, hi = np.percentile(disparity, [1, 99])
    disparity = ((disparity - lo) / max(0.05, hi - lo)).clip(-0.03, 1.1)
    disparity = cv2.bilateralFilter(disparity.astype("f"), 7, 0.05, 3)
    z = 1 / (0.75 + 0.58 * disparity)
    y, x = np.indices((rows, cols), dtype="f")
    uv = np.stack([(x + 0.5) / cols, (y + 0.5) / rows], axis=-1).reshape(-1, 2)
    focal = (photo["focal"] or 0.88) * max(cols, rows)
    xyz = np.stack(
        [z * (x - (cols - 1) / 2) / focal, -z * (y - (rows - 1) / 2) / focal, -z], axis=-1
    ).reshape(-1, 3)
    base = np.arange(rows * cols, dtype="i").reshape(rows, cols)[:-1, :-1].reshape(-1, 1)
    faces = np.vstack([base + [0, cols, 1], base + [1, cols, cols + 1]])
    depths = z.ravel()[faces]
    faces = faces[np.ptp(depths, axis=1) < np.mean(depths, axis=1) * 0.061]
    colors = cv2.resize(rgb, (cols, rows), interpolation=cv2.INTER_AREA).reshape(-1, 3)
    # Sky often forms detached sheets behind a roof. Only trim bright or blue
    # far-field pixels connected to the top edge. Keep normal indoor ceilings.
    r, g, b = colors.astype("f").reshape(rows, cols, 3).transpose(2, 0, 1)
    pale = ((b > 185) & (g > 165) & (r > 150) & (b >= r - 12)) | ((b > 145) & (b - r > 38) & (b > g))
    candidate = (pale & (disparity < 0.14)).astype("uint8")
    _, regions = cv2.connectedComponents(candidate)
    sky = np.isin(regions, regions[0][regions[0] > 0])
    if 0.012 < np.mean(sky) < 0.55 and np.mean(sky[0]) > 0.13:
        remove = cv2.dilate(sky.astype("uint8"), np.ones((5, 5), "uint8"))
        trimmed = faces[~remove.ravel()[faces].any(1)]
        if len(trimmed) > 0.35 * len(faces):
            faces = trimmed
    keep, mapped = np.unique(faces, return_inverse=True)
    surface = Surface(xyz[keep], mapped.reshape(-1, 3), uv[keep], rgb, name="Estimated visible surface")
    return [surface], xyz[keep], colors[keep]


def reconstruct(root: Path, photos: list[dict], report: Report) -> dict:
    start = time.monotonic()
    cv2.setNumThreads(THREADS)
    output = root / "output"
    output.mkdir(exist_ok=True)
    report(3, "Reading photos")
    scene = solve(root, photos, report)
    report(
        35, "Loading depth model" if MODEL.is_file() else "Installing depth model for the first build"
    )
    model = Depth()
    note = None
    cameras = []
    if scene:
        rotation = orientation(root, scene)
        views = build_views(root, scene, model, report)
        try:
            parts, xyz, rgb = fuse(root, scene, views, rotation, report)
        except SparseCoverage:
            scene = None
            note = "Too little shared surface for a mesh. Showing estimated depth from the first photo. Add overlapping views and rebuild."
    if scene is None:
        report(91 if note else 55, "Estimating the visible surface")
        parts, xyz, rgb = single_surface(root, photos[0], model)
        mode = "depth"
        if not note:
            note = (
                "These views could not be aligned. Showing estimated depth from photo 1. Add overlapping angles and rebuild."
                if len(photos) > 1
                else "One photo estimates visible depth. Add overlapping photos for a multi-view reconstruction."
            )
    else:
        mode = "multi"
        if len(scene.frames) < len(photos):
            note = f"{len(scene.frames)} of {len(photos)} photos aligned. Add views between camera positions to include more of the site."
    report(95, "Writing the model and point cloud")
    # Common viewer coordinates are y-up with the longest extent set to ten
    # relative units. No metric dimensions are implied until the user sets scale.
    offset = (xyz.min(0) + xyz.max(0)) * 0.5
    factor = 10.0 / np.maximum(np.ptp(xyz, axis=0).max(), 1e-5)
    xyz = (xyz - offset) * factor
    for part in parts:
        part.vertices = (part.vertices - offset) * factor
    if scene is not None:
        for f in scene.frames:
            position = (rotation @ f.center - offset) * factor
            cameras.append(
                dict(
                    id=f.id,
                    position=position.round(6).tolist(),
                    direction=(rotation @ f.R[2]).round(7).tolist(),
                    up=(-rotation @ f.R[1]).round(7).tolist(),
                    fov=float(np.degrees(2 * np.arctan(f.height / (2 * f.K[1, 1])))),
                    aspect=f.width / f.height,
                )
            )
    else:
        first = photos[0]
        focal = (first["focal"] or 0.88) * max(first["width"], first["height"])
        cameras = [
            dict(
                id=0,
                position=(-offset * factor).tolist(),
                direction=[0, 0, -1],
                up=[0, 1, 0],
                fov=float(np.degrees(2 * np.arctan(first["height"] / (2 * focal)))),
                aspect=first["width"] / first["height"],
            )
        ]
    stats = dict(
        mode=mode,
        registered=len(scene.frames) if scene else 0,
        tracks=len(scene.points) if scene else 0,
        error=round(scene.error, 3) if scene else None,
        cameras=cameras,
        faces=sum(len(p.faces) for p in parts),
        points=len(xyz),
        bounds=[xyz.min(0).tolist(), xyz.max(0).tolist()],
        note=note,
    )
    write_glb(output / "model.glb", parts, {"reconstruction": mode, "units": "relative"})
    write_ply(output / "cloud.ply", xyz, rgb)
    stats["seconds"] = round(time.monotonic() - start, 1)
    stats["size"] = (output / "model.glb").stat().st_size
    return stats
