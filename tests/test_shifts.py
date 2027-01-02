"""The ledger is independent of mutable model data and audited at the project boundary."""

import pytest
from test_studio import create

from server import shifts, store

TIME = 1735688700000
RUN = {
    "planned": 420,
    "losses": {"breakdown": 20, "setup": 15, "supply": 0, "quality": 0, "other": 0},
    "cycle": 40,
    "total": 500,
    "rejected": 20,
}
ENTRY = {
    "revision": 1,
    "id": "h1",
    "line": "Line A",
    "fromTeam": "Day",
    "toTeam": "Night",
    "start": TIME - 28800000,
    "end": TIME,
    "utcOffset": 330,
    "notes": "Inspect seal",
    "production": RUN,
}


@pytest.fixture
def line(client, monkeypatch):
    pid = create(client)
    base = "/api/projects/" + pid
    with store.connect(write=True) as db:
        db.execute("UPDATE projects SET status='ready' WHERE id=?", (pid,))
        db.execute(
            "INSERT INTO readings(project,pin,time,observed,value) VALUES (?,?,?,?,?)",
            (pid, "pump", TIME, TIME - 900000, 12),
        )
    monkeypatch.setattr(shifts, "now", lambda: TIME)
    ticket = {
        "title": "Check pump",
        "id": "work1",
        "due": "2024-12-31",
        "created": TIME - 90000,
        "priority": "critical",
        "assignee": "Maintenance",
    }
    pin = {
        "a": [0, 0, 1],
        "id": "pump",
        "kind": "pin",
        "state": "sensor",
        "unit": "bar",
        "label": "Pump",
        "high": 10,
        "staleMinutes": 10,
        "asset": {"tag": "P-01", "system": "Mechanical", "orders": [ticket]},
    }
    check = {"a": [0, 0, 0], "id": "door", "kind": "pin", "state": "check", "label": "Entrance"}
    assert client.patch(
        base, json={"revision": 0, "studio": {**store.EMPTY, "marks": [pin, check]}}
    ).is_success
    return base + "/shifts"


def test_handover_snapshot_and_single_receipt(client, line):
    assert client.get(line).json() == {"total": 0, "version": 0, "before": None, "items": []}
    first = client.post(line, json=ENTRY).json()
    assert first["input"] == ENTRY
    assert first["receipt"] is None and first["sequence"] == 1
    assert first["snapshot"] == {
        "stations": 2,
        "open": 1,
        "overdue": 1,
        "findings": 0,
        "alarms": 1,
        "gaps": 1,
        "flagged": 2,
        "items": [
            {
                "pin": "pump",
                "label": "Pump",
                "zone": "",
                "tag": "P-01",
                "reading": {"time": TIME - 900000, "value": 12, "unit": "bar"},
                "reasons": [
                    "Last value outside limits",
                    "1 overdue",
                    "Critical work open",
                    "Stale reading",
                ],
                "urgent": True,
                "task": "Check pump",
                "assignee": "Maintenance",
                "due": "2024-12-31",
            },
            {
                "pin": "door",
                "label": "Entrance",
                "zone": "",
                "tag": "Entrance",
                "reading": None,
                "reasons": ["Inspection requested"],
                "urgent": False,
                "task": "",
                "assignee": "",
                "due": "",
            },
        ],
    }
    assert client.post(line, json=ENTRY).json() == first
    base = line.removesuffix("/shifts")
    assert client.patch(base, json={"revision": 1, "studio": store.EMPTY}).is_success
    assert client.get(line).json()["items"] == [first]
    assert client.post(line, json={**ENTRY, "id": "old", "line": "Other"}).status_code == 409
    assert client.post(line, json={**ENTRY, "notes": "change"}).status_code == 409
    assert client.post(line + "/nope/receive", json={"name": "Incoming"}).status_code == 404
    receive = line + "/h1/receive"
    ack = client.post(receive, json={"name": "Night lead"}).json()
    assert ack == {**first, "receipt": {"time": TIME, "actor": "Guest", "name": "Night lead"}}
    assert client.post(receive, json={"name": "Night lead"}).json() == ack
    assert client.post(receive, json={"name": "Someone else"}).status_code == 409
    assert client.get(line).json() == {"items": [ack], "total": 1, "version": 2, "before": None}
    assert client.get(base).json()["revision"] == 2
    assert [
        a["action"]
        for a in client.get(base + "/activity").json()
        if a["action"] in ("handover", "receipt")
    ] == ["receipt", "handover"]
    assert client.delete(base).is_success
    with store.connect() as db:
        assert not db.execute("SELECT * FROM shifts").fetchall()


def test_reject_invalid_shifts_and_impossible_output(client, line):
    for bad in [
        {"start": TIME},
        {"start": TIME - 86400001},
        {"utcOffset": 850},
        {"notes": " "},
        {"end": TIME + 1},
        {"actor": "Forged"},
        {"snapshot": {}},
        {"production": {**RUN, "total": True}},
        *(
            {"production": {**RUN, **part}}
            for part in [
                {"total": 600},
                {"planned": 0},
                {"planned": 481},
                {"cycle": 0},
                {"total": 2.7},
                {"rejected": 520},
                {"losses": {**RUN["losses"], "supply": 410}},
            ]
        ),
    ]:
        assert client.post(line, json={**ENTRY, **bad}).status_code == 422, bad
    assert client.get(line).json()["total"] == 0
    assert client.post(line, json=ENTRY).is_success
    assert client.post(line, json={**ENTRY, "id": "h2", "line": "  lINE  a "}).status_code == 409
    assert client.post(
        line, json={**ENTRY, "id": "h2", "line": "Line B", "production": None}
    ).is_success
    assert client.post(
        line, json={**ENTRY, "id": "h3", "start": TIME - 57600000, "end": TIME - 28800000}
    ).is_success


def test_handover_project_access_and_audit_identity(client, line):
    def register(name):
        client.get("/api/workspace")
        assert client.post(
            "/api/account/register", json={"username": name, "password": "Test-shift-2028"}
        ).is_success
        return dict(client.cookies)

    owner = register("OpsLead")
    client.cookies.clear()
    other = register("Reviewer")
    assert client.get(line).status_code == 404
    assert client.post(line, json=ENTRY).status_code == 404

    def use(cookies):
        client.cookies.clear()
        client.cookies.update(cookies)

    use(owner)
    team = line.removesuffix("/shifts") + "/team/reviewer"
    assert client.put(team, json={"role": "viewer"}).is_success
    assert client.post(line, json=ENTRY).json()["actor"] == "OpsLead"
    use(other)
    assert client.get(line).json()["items"][0]["actor"] == "OpsLead"
    assert client.post(line, json=ENTRY).status_code == 403
    path = line + "/h1/receive"
    assert client.post(path, json={"name": "R"}).status_code == 403
    use(owner)
    assert client.put(team, json={"role": "editor"}).is_success
    use(other)
    assert client.post(path, json={"name": "R"}).json()["receipt"]["actor"] == "Reviewer"
    use(owner)
    assert client.post(path, json={"name": "R"}).status_code == 409
    assert client.delete(team).is_success
    use(other)
    assert client.get(line).status_code == 404


def test_bounds_and_pagination(client, line):
    for n in range(52):
        stamp = TIME - n * 3600000
        assert client.post(
            line,
            json={**ENTRY, "id": f"b{n}", "start": stamp - 3600000, "end": stamp, "production": None},
        ).is_success
    page = client.get(line).json()
    assert page["before"] == 3 and len(page["items"]) == 50
    last = client.get(line + "?before=3").json()
    assert [entry["sequence"] for entry in last["items"]] == [2, 1] and last["before"] is None
    assert page["version"] == last["total"] == 52
