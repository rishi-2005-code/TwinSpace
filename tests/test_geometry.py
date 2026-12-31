"""Regression checks for projections, scale fitting and the normalized GLB/PLY writers."""

import json
import struct

import numpy as np
import pytest
import trimesh

from server.reconstruction.alignment import Frame, Scene
from server.reconstruction.estimation import View, fit_disparity, select_views
from server.reconstruction.formats import Surface, write_glb, write_ply


def frame(index, tracks):
    k = np.array([[600, 0, 320], [0, 600, 240], [0, 0, 1]], dtype=np.float32)
    return Frame(index, np.eye(3), np.array([-index, 0, 0]), k, 0, 640, 480, np.asarray(tracks))


def test_world_projection():
    camera = frame(3, [])
    np.testing.assert_allclose(camera.center, [3, 0, 0])
    pixels = np.zeros((480, 640), dtype=np.float32)
    view = View(camera, np.zeros((480, 640, 3), dtype=np.uint8), pixels, pixels > 0, camera.K, pixels)
    u, v, z = view.project(np.array([[3, 0, 4], [4, 0, 4], [3, 1, 4]], dtype=np.float32))
    np.testing.assert_allclose([u, v, z], [[320, 470, 320], [240, 240, 390], [4, 4, 4]])


def test_scale_and_offset_are_robust_to_outliers():
    y, x = np.mgrid[:120, :180]
    pred = (0.6 * x + 0.9 * y).astype(np.float32)
    truth = 1 / (0.001 * pred + 0.15)
    coords = np.mgrid[5:180:10, 5:120:10].reshape(2, -1).T
    sparse = truth[coords[:, 1], coords[:, 0]].copy()
    sparse[::17] *= 2.1
    depth, valid = fit_disparity(pred, coords, sparse)
    assert valid.mean() > 0.85
    assert np.max(abs(depth[valid] - truth[valid]) / truth[valid]) < 0.01


def test_frame_budget_preserves_distinct_coverage():
    pts = np.ones((90, 3))
    frames = [frame(i, np.arange(30) + 30 * (i // 10)) for i in range(30)]
    selected = select_views(Scene(frames, pts, pts, 0), limit=6)
    assert len({f.id for f in selected}) == 6
    assert len(np.unique(np.concatenate([f.tracks for f in selected]))) == len(pts)


def test_exports_round_trip_without_external_files(tmp_path):
    vertices = np.array([[-1, 0, 1], [1, 0, 1], [0, 1, 0]], dtype=np.float32)
    faces = np.array([[0, 1, 2]], dtype=np.int32)
    colors = np.array([[255, 0, 0], [0, 255, 0], [0, 0, 255]], dtype=np.uint8)
    uv = np.array([[0, 0], [1, 0], [0.5, 1]], dtype=np.float32)
    texture = np.full((16, 16, 3), 155, dtype=np.uint8)
    parts = [Surface(vertices, faces, uv, texture), Surface(vertices + 2, faces, colors=colors)]
    ply, glb = tmp_path / "cloud.ply", tmp_path / "model.glb"
    write_ply(ply, vertices, colors)
    write_glb(glb, parts, {"units": "relative"})
    binary = glb.read_bytes()
    magic, version, size, length, tag = struct.unpack_from("<4sIIII", binary)
    assert (magic, version, size, tag) == (b"glTF", 2, len(binary), 0x4E4F534A)
    doc = json.loads(binary[20 : 20 + length])
    assert doc["nodes"][0]["extras"]["units"] == "relative"
    assert all("uri" not in item for item in [*doc["buffers"], *doc["images"]])
    assert all(view["byteOffset"] % 4 == 0 for view in doc["bufferViews"])
    scene = trimesh.load_scene(glb)
    assert sum(len(g.faces) for g in scene.geometry.values()) == 2
    cloud = trimesh.load(ply)
    np.testing.assert_allclose(cloud.vertices, vertices)
    np.testing.assert_array_equal(cloud.colors[:, :3], colors)
    with pytest.raises(ValueError):
        write_glb(glb, [Surface(np.full((3, 3), np.nan), faces)])
