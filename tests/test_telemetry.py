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


def test_device_retries_are_key_scoped_and_do_not_append(client, feed):
    uri, url, headers, clock = feed
    body = {"value": 5.4, "eventId": "PLC-A_124"}
    first = client.post(url, json=body, headers=headers)
    assert first.status_code == 201
    second = client.post(url, json=body, headers=headers)
    assert second.status_code == 200 and second.json() == first.json()
    assert client.post(url, json={**body, "value": 5.5}, headers=headers).status_code == 409
    assert client.post(url, json={**body, "eventId": "x y"}, headers=headers).status_code == 422
    assert client.post(url, json=body).status_code == 401
    assert len(client.get(uri + "/sensors").json()["pump"]["history"]) == 1
    key = client.post(uri + "/sensors/pump/key").json()["token"]
    clock[0] += 1000
    assert client.post(url, json=body, headers=headers).status_code == 401
    assert client.post(url, json=body, headers={"Authorization": "Bearer " + key}).status_code == 201
    assert "eventId" not in client.get(uri + "/sensors").text


def test_observation_delay_and_measurement_order(client, feed):
    uri, url, headers, clock = feed
    stamp = clock[0]
    item = {"value": 8, "eventId": "delayed", "observedAt": stamp - 20000}
    for value in (stamp + 1, stamp - 86400001, 1.75, False):
        assert client.post(url, json={**item, "observedAt": value}, headers=headers).status_code == 422
    first = client.post(url, json=item, headers=headers)
    assert first.json() == {"time": stamp - 20000, "received": stamp, "value": 8}
    clock[0] += 2000
    assert client.post(url, json=item, headers=headers).json() == first.json()
    assert client.post(url, json={**item, "observedAt": stamp}, headers=headers).status_code == 409
    assert (
        client.post(
            url, json={**item, "eventId": "older", "observedAt": stamp - 21000}, headers=headers
        ).status_code
        == 409
    )
    assert client.post(url, json={"value": 10}, headers=headers).is_success
    history = client.get(uri + "/sensors").json()["pump"]["history"]
    assert [r["time"] for r in history] == [stamp - 20000, stamp + 2000]
    assert history[0]["received"] == stamp


def test_query_single_channel_bounded_history(client, feed):
    uri, url, headers, _ = feed
    pid = uri.rsplit("/", 1)[1]
    with store.connect(write=True) as db:
        db.executemany(
            "INSERT INTO readings(project,pin,time,value) VALUES (?,'pump',?,?)",
            [(pid, n, n) for n in range(1000)],
        )
    assert client.post(url, json={"value": 1200}, headers=headers).is_success
    assert len(client.get(uri + "/sensors").json()["pump"]["history"]) == 64
    result = client.get(uri + "/sensors?full=true&sensor=pump").json()
    assert set(result) == {"pump"}
    history = result["pump"]["history"]
    assert len(history) == 1000 and history[0]["value"] == 1 and history[-1]["value"] == 1200
    assert history[0]["source"] == "unknown"
    assert client.get(uri + "/sensors?sensor=other").status_code == 404
    client.cookies.clear()
    assert client.get(uri + "/sensors?sensor=pump").status_code == 401
