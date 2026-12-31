import io

from PIL import Image

from server import store


def jpg(color):
    file = io.BytesIO()
    img = Image.new("RGB", (460, 250), color)
    exif = Image.Exif()
    exif[274] = 6
    exif[315] = "Private name"
    img.save(file, format="JPEG", exif=exif)
    return ("../private.jpg", file.getvalue(), "image/jpeg")


def create(client):
    response = client.post(
        "/api/projects",
        data={"name": "  Mill  ", "category": "Industrial"},
        files=[("photos", jpg("blue")), ("photos", jpg("red"))],
    )
    assert response.status_code == 202, response.text
    project = response.json()
    assert project["name"] == "Mill"
    assert project["photos"] == [{"id": i, "width": 250, "height": 460} for i in range(2)]
    return project["id"]


def test_rebuild_and_files(client):
    pid = create(client)
    base = "/api/projects/" + pid
    check = client.get(base + "/files/images/000.jpg")
    assert not Image.open(io.BytesIO(check.content)).getexif()
    assert check.headers["cache-control"] == "private, no-store"
    assert client.get(base + "/files/work/features.db").status_code == 404
    assert client.post(base + "/cancel").json()["status"] == "cancelled"
    assert client.post(base + "/retry").json()["status"] == "queued"
    assert client.post(base + "/retry").status_code == 409
    result = client.post(
        "/api/projects",
        data={"name": "Revision", "source": pid, "retain": "[1]"},
        files={"photos": jpg("green")},
    )
    assert result.status_code == 202
    assert len(result.json()["photos"]) == 2
    second = "/api/projects/" + result.json()["id"]
    assert (
        client.get(second + "/files/images/000.jpg").content
        == client.get(base + "/files/images/001.jpg").content
    )
    assert client.delete(base).status_code == 204
    assert not store.project_folder(pid).exists()
    assert client.get(second).status_code == 200


def test_payload_validation(client):
    for files in [[], [("photos", jpg("blue"))] * 2, [("photos", ("fake.jpg", b"not an image"))]]:
        r = client.post("/api/projects", data={"name": "Mill"}, files=files)
        assert r.status_code == 422
    assert not list(store.PROJECTS.iterdir())
    assert client.post("/api/projects", headers={"X-TwinSpace": ""}).status_code == 403
    assert client.get("/api/workspace").json()["projects"] == []


def test_owner_and_concurrent_edits(client):
    pid = create(client)
    base = "/api/projects/" + pid
    assert client.patch(base, json={"revision": 0, "name": "Revised"}).status_code == 200
    assert client.patch(base, json={"revision": 0, "name": "Overwrite"}).status_code == 409
    creds = {"username": "studio_user", "password": "a-test-only-password"}
    assert client.post("/api/account/register", json=creds).status_code == 200
    assert client.get("/api/workspace").json()["username"] == "studio_user"
    assert client.post("/api/logout").status_code == 200
    assert client.get("/api/workspace").json()["projects"] == []
    assert client.get(base).status_code == 404
    assert client.get(base + "/files/thumbs/000.jpg").status_code == 404
    assert client.delete(base).status_code == 404
    assert (
        client.post("/api/projects", data={"name": "Bad", "source": pid, "retain": "[0]"}).status_code
        == 404
    )
    assert (
        client.post("/api/account/login", json={**creds, "password": "wrong-password"}).status_code
        == 401
    )
    assert client.post("/api/account/login", json=creds).status_code == 200
    assert client.get(base).json()["name"] == "Revised"


def test_sensor_boundaries(client):
    pid = create(client)
    with store.connect(write=True) as db:
        db.execute("UPDATE projects SET status='ready' WHERE id=?", (pid,))
    pin = {
        "id": "s1",
        "kind": "pin",
        "label": "Coolant",
        "a": [0, 1, 2],
        "state": "sensor",
        "unit": "°C",
    }
    base = "/api/projects/" + pid
    studio = {**store.EMPTY, "marks": [pin]}
    assert client.patch(base, json={"revision": 0, "studio": studio}).status_code == 200
    key = base + "/sensors/s1/key"
    token = client.post(key).json()["token"]
    feed = "/api/ingest/" + pid + "/s1"
    headers = {"Authorization": "Bearer " + token, "X-TwinSpace": ""}
    assert client.post(feed, json={"value": 27}).status_code == 401
    assert client.post(feed, json={"value": 27}, headers=headers).status_code == 201
    assert client.post(feed, json={"value": 27}, headers=headers).status_code == 429
    assert client.get(base + "/sensors").json()["s1"]["history"][-1]["value"] == 27
    assert client.post(key).json()["token"] != token
    assert client.post(feed, json={"value": 27}, headers=headers).status_code == 401
    assert client.delete(key).status_code == 204
    assert client.patch(base, json={"revision": 1, "studio": store.EMPTY}).status_code == 200
    with store.connect() as db:
        assert db.execute("SELECT COUNT(*) FROM readings").fetchone()[0] == 0
    assert client.post(key).status_code == 404
