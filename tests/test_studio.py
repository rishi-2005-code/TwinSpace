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


def test_team_permissions_and_project_activity(client):
    def signup(name):
        assert client.get("/api/workspace").status_code == 200
        response = client.post(
            "/api/account/register", json={"username": name, "password": "Studio-test-2027"}
        )
        assert response.status_code == 200
        return dict(client.cookies)

    alice = signup("Facilities")
    pid = create(client)
    with store.connect(write=True) as db:
        db.execute("UPDATE projects SET status='ready' WHERE id=?", (pid,))
    base = "/api/projects/" + pid
    pin = {
        "id": "thermometer",
        "kind": "pin",
        "state": "sensor",
        "label": "Temperature",
        "a": [1, 2, 3],
        "unit": "°C",
        "asset": {"tag": "EX-42", "system": "HVAC", "criticality": "high", "orders": []},
    }
    patch = {"revision": 0, "studio": {**store.EMPTY, "marks": [pin]}}
    assert client.patch(base, json=patch).status_code == 200
    key = base + "/sensors/thermometer/key"
    token = client.post(key).json()["token"]
    client.cookies.clear()
    bob = signup("Engineer")

    def as_user(profile):
        client.cookies.clear()
        client.cookies.update(profile)

    assert client.get(base).status_code == 404
    assert client.get(base + "/activity").status_code == 404
    as_user(alice)
    team = base + "/team/engineer"
    assert client.put(team, json={"role": "owner"}).status_code == 422
    assert client.put(team, json={"role": "viewer"}).status_code == 200
    assert client.get(base + "/team").json()["members"] == [{"username": "Engineer", "role": "viewer"}]
    as_user(bob)
    assert client.get("/api/workspace").json()["projects"][0]["role"] == "viewer"
    assert client.get(base + "/files/images/000.jpg").status_code == 200
    assert client.get(base + "/sensors").status_code == 200
    assert client.patch(base, json={"revision": 1, "name": "New"}).status_code == 403
    assert client.post(base + "/sensors/thermometer/values", json={"value": 28}).status_code == 403
    forbidden = client.post(
        base + "/sensors/import",
        json={
            "revision": 1,
            "retire": 0,
            "series": [
                {
                    "pin": "thermometer",
                    "unit": "",
                    "previous": None,
                    "samples": [{"time": 10000, "value": 28}],
                }
            ],
        },
    )
    assert forbidden.status_code == 403
    assert client.put(team, json={"role": "editor"}).status_code == 403
    assert client.delete(base).status_code == 403
    as_user(alice)
    assert client.put(team, json={"role": "editor"}).status_code == 200
    as_user(bob)
    assert client.get(base).json()["role"] == "editor"
    assert client.patch(base, json={"revision": 1, "name": "Cooler"}).status_code == 200
    assert client.post(base + "/sensors/thermometer/values", json={"value": 28}).status_code == 200
    assert client.patch(base, json={"revision": 2, "studio": store.EMPTY}).status_code == 403
    assert client.post(key).status_code == 403
    assert client.delete(key).status_code == 403
    assert client.delete(base).status_code == 403
    assert client.delete(team).status_code == 403
    assert client.post(base + "/cancel").status_code == 403
    assert (
        client.post("/api/projects", data={"source": pid, "name": "Copy", "retain": "[0]"}).status_code
        == 403
    )
    events = client.get(base + "/activity")
    assert token not in events.text
    assert events.json()[0]["actor"] == "Engineer"
    assert events.json()[0]["action"] == "reading"
    as_user(alice)
    assert client.delete(team).status_code == 204
    as_user(bob)
    assert client.get("/api/workspace").json()["projects"] == []
    for path in ("", "/files/images/000.jpg", "/sensors", "/activity", "/team"):
        assert client.get(base + path).status_code == 404
    as_user(alice)
    assert client.get(base).json()["name"] == "Cooler"
    assert client.delete(base).status_code == 204
    with store.connect() as db:
        assert db.execute("SELECT COUNT(*) FROM activity").fetchone()[0] == 0


def test_facility_data_validation(client):
    pid = create(client)
    base = "/api/projects/" + pid
    with store.connect(write=True) as db:
        db.execute("UPDATE projects SET status='ready' WHERE id=?", (pid,))
    area = {
        "id": "zone",
        "label": "Plant floor",
        "kind": "area",
        "a": [0, 0, 0],
        "points": [[1, 0, 0], [1, 0, 1], [0, 0, 1]],
    }
    task = {
        "id": "order1",
        "title": "Test circuit breaker",
        "due": "2027-05-10",
        "created": 10,
        "assignee": "Field ops",
        "interval": 180,
    }
    pin = {
        "id": "asset",
        "kind": "pin",
        "label": "Distribution board",
        "a": [0, 1, 0],
        "asset": {"tag": "DB-01", "system": "Electrical", "criticality": "critical", "orders": [task]},
    }

    def update(*items, revision=0):
        return client.patch(
            base, json={"revision": revision, "studio": {**store.EMPTY, "marks": items}}
        )

    assert (
        update(
            pin, {**pin, "id": "different", "asset": {**pin["asset"], "tag": "db-01", "orders": []}}
        ).status_code
        == 422
    )
    assert update({**area, "points": [[1, 0, 0], [2, 0, 0]]}).status_code == 422
    assert update({**area, "points": [[1, 1, 1], [1, 1, 1]]}).status_code == 422
    assert update({**area, "points": [[3, 0, 2], [0, 0, 2], [1, 0, 0]]}).status_code == 422
    assert update({**area, "id": "__proto__"}).status_code == 422
    task["due"] = "2027-02-30"
    assert update(pin).status_code == 422
    task["due"] = "2027-03-18"
    assert update(pin, area).status_code == 200
    task["status"] = "closed"
    assert update(pin, area, revision=1).status_code == 422
    task.update(resolution="Continuity checked", result="passed", finished=200)
    assert update(pin, area, revision=1).status_code == 200
    assert "closed" in client.get(base + "/activity").json()[0]["summary"]
    assert client.get(base).json()["studio"]["marks"][0]["asset"]["orders"][0]["interval"] == 180

    task["resolution"] = "Rewriting history"
    assert update(pin, area, revision=2).status_code == 409
    task.update(status="open", resolution="", finished=None, result=None)
    assert update(pin, area, revision=2).status_code == 409
    pin["asset"]["orders"] = []
    assert update(pin, area, revision=2).status_code == 409
    assert client.get(base).json()["studio"]["marks"][0]["asset"]["orders"][0]["result"] == "passed"
    assert update(area, revision=2).status_code == 200
