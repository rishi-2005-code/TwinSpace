import pytest
from test_studio import create

from server import readings, store


@pytest.fixture
def feed(client, monkeypatch):
    pid = create(client)
    uri = "/api/projects/" + pid
    with store.connect(write=True) as db:
        db.execute("UPDATE projects SET status='ready' WHERE id=?", (pid,))
    marks = [
        {"id": name, "a": [0, 1, 2], "kind": "pin", "label": name, "state": "sensor", "unit": "kPa"}
        for name in ["pump", "pipe"]
    ]
    assert client.patch(uri, json={"revision": 0, "studio": {**store.EMPTY, "marks": marks}}).is_success
    key = client.post(uri + "/sensors/pump/key").json()["token"]
    stamp = [1700000000000]
    monkeypatch.setattr(readings, "now", lambda: stamp[0])
    return uri, "/api/ingest/" + pid + "/pump", {"Authorization": "Bearer " + key}, stamp


def test_sensor_provenance(client, feed):
    uri, url, headers, clock = feed
    assert client.post(url, json={"value": 22}, headers=headers).is_success
    clock[0] += 1000
    assert client.post(uri + "/sensors/pump/values", json={"value": 24}).is_success
    data = client.get(uri + "/sensors").json()["pump"]["history"]
    assert [r["source"] for r in data] == ["device", "manual"]
