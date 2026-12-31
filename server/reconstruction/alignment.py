"""Calibrated structure from motion using CPU COLMAP and upright architectural cues."""

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
import pycolmap as colmap
from scipy.spatial import cKDTree

from server.config import THREADS

Report = Callable[[int, str], None]


@dataclass
class Frame:
    id: int
    R: np.ndarray  # world to camera, OpenCV convention
    t: np.ndarray
    K: np.ndarray
    radial: float
    width: int
    height: int
    tracks: np.ndarray  # indices into Scene.points

    @property
    def center(self):
        return -self.R.T @ self.t

    def pixels(self, root: Path, edge: int):
        scale = min(1.0, edge / max(self.width, self.height))
        w, h = round(self.width * scale), round(self.height * scale)
        img = cv2.imread(str(root / "images" / f"{self.id:03d}.jpg"))
        img = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
        K = np.diag([w / self.width, h / self.height, 1.0]) @ self.K
        K[:2, 2] -= 0.5
        if abs(self.radial) > 1e-5:
            img = cv2.undistort(img, K, np.array([self.radial, 0, 0, 0, 0]), None, K)
        return cv2.cvtColor(img, cv2.COLOR_BGR2RGB), K.astype("f")


@dataclass
class Scene:
    frames: list[Frame]
    points: np.ndarray
    rgb: np.ndarray
    error: float


def solve(root: Path, photos: list[dict], report: Report) -> Scene | None:
    """Returns only the largest connected reconstruction. Unobserved views stay unregistered."""
    if len(photos) < 2:
        return None
    colmap.logging.minloglevel = colmap.logging.WARNING
    folder, work = root / "images", root / "work"
    db = work / "features.db"
    sparse = work / "sparse"
    sparse.mkdir(parents=True, exist_ok=True)
    same = len({(p["width"], p["height"], p["focal"]) for p in photos}) == 1
    report(7, "Finding distinctive features")
    reader = colmap.ImageReaderOptions()
    reader.camera_model = "SIMPLE_RADIAL"
    reader.default_focal_length_factor = 0.90
    extractor = colmap.FeatureExtractionOptions()
    extractor.num_threads = THREADS
    extractor.max_image_size = 1600
    extractor.sift.max_num_features = 5200
    extractor.sift.first_octave = 0
    colmap.extract_features(
        db,
        folder,
        camera_mode=colmap.CameraMode.SINGLE if same else colmap.CameraMode.PER_IMAGE,
        reader_options=reader,
        extraction_options=extractor,
        device=colmap.Device.cpu,
    )
    with colmap.Database.open(db) as database:
        for image in database.read_all_images():
            focal = photos[int(Path(image.name).stem)]["focal"]
            if focal:
                camera = database.read_camera(image.camera_id)
                params = camera.params.copy()
                params[0] = focal * max(camera.width, camera.height)
                camera.params = params
                camera.has_prior_focal_length = True
                database.update_camera(camera)
    report(17, "Matching overlapping views")
    matcher = colmap.FeatureMatchingOptions()
    matcher.num_threads = THREADS
    matcher.max_num_matches = 8192
    if len(photos) <= 26:
        colmap.match_exhaustive(db, matching_options=matcher, device=colmap.Device.cpu)
    else:
        pairs = colmap.SequentialPairingOptions()
        pairs.overlap = 8
        pairs.num_threads = THREADS
        colmap.match_sequential(
            db, matching_options=matcher, pairing_options=pairs, device=colmap.Device.cpu
        )

    report(30, "Solving camera positions")
    options = colmap.IncrementalPipelineOptions()
    options.num_threads = THREADS
    options.random_seed = 13
    options.max_num_models = 3
    options.min_model_size = min(len(photos), 3)
    options.mapper.init_min_num_inliers = 40
    options.mapper.init_min_tri_angle = 6.0
    options.mapper.abs_pose_min_num_inliers = 20
    options.mapper.random_seed = 13
    options.init_num_trials = 80
    options.min_focal_length_ratio = 0.30
    options.max_focal_length_ratio = 8.0
    options.max_extra_param = 0.32
    options.ba_refine_focal_length = len(photos) >= 4
    options.ba_refine_extra_params = len(photos) >= 5
    options.triangulation.ignore_two_view_tracks = False
    options.triangulation.min_angle = 1.3
    reconstructions = colmap.incremental_mapping(db, folder, sparse, options=options)
    if not reconstructions:
        return None
    model = max(reconstructions.values(), key=lambda m: (m.num_reg_images(), m.num_points3D()))
    return read_alignment(model)


def read_alignment(model: colmap.Reconstruction) -> Scene | None:
    if model.num_reg_images() < 2 or model.num_points3D() < 35:
        return None
    model.update_point_3d_errors()
    ids = sorted(i for i, p in model.points3D.items() if p.error < 3.6 and np.isfinite(p.xyz).all())
    if len(ids) < 35:
        return None
    points = np.array([model.points3D[i].xyz for i in ids])
    # Discard isolated triangulation outliers before estimating the capture volume.
    distances = cKDTree(points).query(points, k=6)[0][:, -1]
    keep = distances <= np.percentile(distances, 90) * 3.5
    if keep.sum() < 35:
        return None
    ids = [i for i, m in zip(ids, keep, strict=True) if m]
    lookup = {n: i for i, n in enumerate(ids)}
    points = points[keep]
    colors = np.array([model.points3D[i].color for i in ids])
    frames = []
    for image in model.images.values():
        camera = image.camera
        if not image.has_pose:
            continue
        extrinsic = image.cam_from_world()
        tracks = [
            lookup[p.point3D_id] for p in image.get_observation_points2D() if p.point3D_id in lookup
        ]
        if len(tracks) < 15:
            continue
        frames.append(
            Frame(
                int(Path(image.name).stem),
                extrinsic.rotation.matrix(),
                extrinsic.translation.copy(),
                camera.calibration_matrix(),
                float(camera.params[3]),
                camera.width,
                camera.height,
                np.asarray(tracks),
            )
        )
    if len(frames) < 2:
        return None
    return Scene(
        sorted(frames, key=lambda a: a.id),
        points,
        colors,
        float(model.compute_mean_reprojection_error()),
    )


def unit(v):
    return v / max(1e-9, np.linalg.norm(v))


def orientation(root: Path, scene: Scene) -> np.ndarray:
    """Vertical building edges generate planes through their camera centers.

    The vertical axis lies on these planes. Fit it robustly, using device up as a
    weak prior to avoid flips when the capture lacks architectural lines.
    """
    frames = scene.frames
    up = unit(np.median([-f.R[1] for f in frames], axis=0))
    normals, weights = [], []
    lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
    for f in frames[:: max(1, len(frames) // 12)]:
        img, K = f.pixels(root, 620)
        lines = lsd.detect(cv2.cvtColor(img, cv2.COLOR_RGB2GRAY))[0]
        if lines is None:
            continue
        lines = lines.reshape(-1, 4)
        x1, y1, x2, y2 = lines.T
        ok = (np.abs(x1 - x2) < 0.38 * np.abs(y1 - y2)) & (np.abs(y1 - y2) > img.shape[0] * 0.06)
        if not ok.any():
            continue
        rays = np.c_[lines[:, :2], np.ones(len(lines))][ok] @ np.linalg.inv(K).T @ f.R
        ends = np.c_[lines[:, 2:], np.ones(len(lines))][ok] @ np.linalg.inv(K).T @ f.R
        n = np.cross(rays, ends)
        normals.extend(n / np.linalg.norm(n, axis=1)[:, None])
        weights.extend(np.abs(y1[ok] - y2[ok]))
    if len(normals) > 12:
        A = np.array(normals)
        w = np.array(weights) / sum(weights)
        axis = up.copy()
        for sigma in (0.15, 0.08, 0.035, 0.02):
            robust = w / (1 + (A @ axis / sigma) ** 2)
            matrix = (A.T * robust) @ A + 0.004 * (np.eye(3) - np.outer(up, up))
            axis = np.linalg.eigh(matrix)[1][:, 0]
        if abs(axis @ up) > 0.76:
            up = np.sign(axis @ up) * axis
    forward = np.mean([f.R[2] for f in frames], axis=0)
    if np.linalg.norm(np.cross(forward, up)) < 0.35:
        forward = frames[0].R[2]
    right = unit(np.cross(forward, up))
    if np.linalg.norm(right) < 0.99:
        right = unit(frames[0].R[0] - up * (frames[0].R[0] @ up))
    return np.stack([right, up, unit(np.cross(right, up))])
