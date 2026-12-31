"""Run the real worker using bundled photos. No network or external dataset is required."""

import io
import time
from pathlib import Path

import numpy as np
import pytest
import trimesh
from fastapi.testclient import TestClient
from PIL import Image

from server.config import MODEL_DIR
from server.main import app

PHOTOS = Path(__file__).resolve().parents[1] / "web/public/samples/foundry/practice"
pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(
        not (MODEL_DIR / "depth-anything-v2-small.onnx").is_file(),
        reason="Run python -m server.reconstruction.depth to enable CPU integration tests",
    ),
]


def upload(studio, images):
    response = studio.post(
        "/api/projects",
        data={"name": "Fixture"},
        files=[("photos", (f"image{i}.jpg", data, "image/jpeg")) for i, data in enumerate(images)],
    )
    assert response.status_code == 202, response.text
    url = "/api/projects/" + response.json()["id"]
    deadline = time.monotonic() + 180
    progress = 0
    while time.monotonic() < deadline:
        item = studio.get(url).json()
        assert item["progress"] >= progress
        progress = item["progress"]
        if item["status"] == "ready":
            return url, item
        assert item["status"] in {"queued", "processing"}, item
        time.sleep(0.25)
    pytest.fail("Reconstruction failed to finish within 180 seconds")


@pytest.fixture
def running(isolated, monkeypatch):
    monkeypatch.setenv("TWINSPACE_MODELS", str(MODEL_DIR))
    monkeypatch.setenv("TWINSPACE_OFFLINE", "1")
    with TestClient(app, headers={"X-TwinSpace": "studio"}) as studio:
        studio.get("/api/workspace")
        yield studio


def test_overlapping_images_produce_a_textured_mesh(running):
    views = [path.read_bytes() for path in sorted(PHOTOS.glob("*.jpg"))[:6]]
    url, item = upload(running, views)
    result = item["result"]
    assert result["mode"] == "multi"
    assert result["registered"] >= 5
    assert len(result["cameras"]) == result["registered"]
    assert result["error"] < 2 and result["tracks"] > 100
    for camera in result["cameras"]:
        assert abs(np.dot(camera["up"], camera["direction"])) < 1e-5
        assert 0 < camera["fov"] < 180
    output = url + "/files/output/"
    glb = running.get(output + "model.glb").content
    assert len(glb) == result["size"]
    mesh = trimesh.load_scene(io.BytesIO(glb), file_type="glb")
    assert sum(len(part.faces) for part in mesh.geometry.values()) == result["faces"] > 500
    assert any(part.visual.kind == "texture" for part in mesh.geometry.values())
    assert mesh.extents.max() == pytest.approx(10, abs=0.01)
    cloud = trimesh.load(io.BytesIO(running.get(output + "cloud.ply").content), file_type="ply")
    assert len(cloud.vertices) == result["points"] > 250
    np.testing.assert_allclose(mesh.bounds, cloud.bounds, atol=0.001)
    assert item["studio"]["scale"] is None


def test_nonoverlap_is_explicit_and_first_view_remains_usable(running):
    blank = io.BytesIO()
    Image.new("RGB", (450, 300), "gray").save(blank, "JPEG")
    url, item = upload(running, [(PHOTOS / "01.jpg").read_bytes(), blank.getvalue()])
    result = item["result"]
    assert result["mode"] == "depth"
    assert result["registered"] == 0
    assert "photo 1" in result["note"]
    assert result["faces"] > 1000
    assert [camera["id"] for camera in result["cameras"]] == [0]
    assert running.get(url + "/files/output/model.glb").content[:4] == b"glTF"
