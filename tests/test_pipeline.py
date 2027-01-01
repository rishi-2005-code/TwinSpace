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


def test_recover_project_team_and_sensor_from_an_offline_snapshot(isolated, monkeypatch):
    """Reopen an actual reconstruction after a full operator-led recovery."""
    from server import store
    from server.manage import main

    monkeypatch.setenv("TWINSPACE_MODELS", str(MODEL_DIR))
    monkeypatch.setenv("TWINSPACE_OFFLINE", "1")
    account = {"username": "Maintenance", "password": "Demo-account-recovery1"}
    colleague = {"username": "Inspector", "password": "Demo-account-recovery2"}
    headers = {"X-TwinSpace": "studio"}
    with TestClient(app, headers=headers) as studio:
        studio.get("/api/workspace")
        assert studio.post("/api/account/register", json=colleague).is_success
        studio.post("/api/logout")
        studio.get("/api/workspace")
        assert studio.post("/api/account/register", json=account).is_success
        url, item = upload(studio, [(PHOTOS / "01.jpg").read_bytes()])
        image = studio.get(url + "/files/output/model.glb").content
        pin = {"id": "s1", "a": [0, 0, 0], "label": "Pump", "kind": "pin", "state": "sensor"}
        assert studio.patch(
            url, json={"revision": item["revision"], "studio": {**store.EMPTY, "marks": [pin]}}
        ).is_success
        assert studio.put(url + "/team/Inspector", json={"role": "viewer"}).is_success
        assert studio.post(url + "/sensors/s1/key").is_success
        assert studio.post(url + "/sensors/s1/values", json={"value": 14}).is_success

    archive = isolated.parent / "dr.tsbackup"
    final = isolated.parent / "copy"
    main(["backup", str(archive)])
    main(["verify", str(archive)])
    main(["restore", str(archive), str(final)])
    monkeypatch.setattr(store, "DATA", final)
    monkeypatch.setattr(store, "PROJECTS", final / "projects")
    monkeypatch.setattr(store, "DATABASE", final / "studio.db")
    monkeypatch.setenv("TWINSPACE_DATA", str(final))
    with TestClient(app, headers=headers) as recovered:
        assert not recovered.get("/api/workspace").json()["projects"]
        assert recovered.post("/api/account/login", json=colleague).is_success
        assert recovered.get(url).json()["role"] == "viewer"
        assert recovered.get(url + "/files/output/model.glb").content == image
        values = recovered.get(url + "/sensors").json()["s1"]
        assert values["history"][0]["value"] == 14 and not values["connected"]
        assert recovered.get(url + "/activity").json()[0]["actor"] == "Maintenance"
