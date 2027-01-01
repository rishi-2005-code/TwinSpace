"""Production deployment controls and failure modes."""

import pytest

from server import config


def test_integer_limits(monkeypatch):
    name = "TWINSPACE_TEST_LIMIT"
    monkeypatch.delenv(name, raising=False)
    assert config.integer(name, 40) == 40
    monkeypatch.setenv(name, " 9 ")
    assert config.integer(name, 1, maximum=9) == 9
    for bad in ("", "-1", "one", "1.5", "0", "10", "１", "9" * 5000):
        monkeypatch.setenv(name, bad)
        with pytest.raises(ValueError, match=name):
            config.integer(name, 1, maximum=9)


def test_closed_registration_preserves_login(client, monkeypatch):
    credentials = {"username": "PlantManager", "password": "Test-user-account"}
    assert client.post("/api/account/register", json=credentials).is_success
    client.post("/api/logout")
    monkeypatch.setattr(config, "ALLOW_REGISTRATION", False)
    assert client.get("/api/workspace").json()["policy"]["registration"] is False
    assert (
        client.post("/api/account/register", json={**credentials, "username": "NewUser"}).status_code
        == 403
    )
    assert client.post("/api/account/login", json=credentials).is_success


def test_boolean_flags(monkeypatch):
    for raw, valid in [("TRUE", True), ("1", True), (" 0 ", False), ("false", False)]:
        monkeypatch.setenv("TEST_FLAG", raw)
        assert config.flag("TEST_FLAG", not valid) == valid
    monkeypatch.setenv("TEST_FLAG", "invalid")
    with pytest.raises(ValueError, match="TEST_FLAG"):
        config.flag("TEST_FLAG", True)


def test_restricted_builds_block_new_uploads_and_retries(client, monkeypatch):
    from test_studio import create

    pid = create(client)
    base = f"/api/projects/{pid}"
    assert client.post(base + "/cancel").is_success
    monkeypatch.setattr(config, "ALLOW_GUEST_BUILDS", False)
    assert client.get("/api/workspace").json()["policy"]["guestBuilds"] is False
    assert client.post("/api/projects", content=b"").status_code == 403
    assert client.post(base + "/retry").status_code == 403
    assert client.get(base).is_success
    assert client.post(
        "/api/account/register", json={"username": "Foreman", "password": "Foreman-test-account"}
    ).is_success
    assert client.post(base + "/retry").is_success
    assert create(client) != pid


def test_session_age_and_cookie_policy(client, monkeypatch):
    from server import store

    client.cookies.clear()
    monkeypatch.setattr(config, "SESSION_SECONDS", 3600)
    monkeypatch.setattr(config, "SECURE_COOKIES", True)
    now = store.now()
    response = client.get("/api/workspace")
    cookie = response.headers["set-cookie"].lower()
    assert "max-age=3600" in cookie and "httponly" in cookie and "secure" in cookie
    with store.connect() as db:
        expires = db.execute("SELECT min(expires) FROM sessions").fetchone()[0]
    assert now + 3600000 <= expires <= store.now() + 3600000


def test_revoke_other_sessions(client):
    from server import store

    credentials = {"username": "Station7", "password": "Station-session-test"}
    assert client.delete("/api/sessions/others").status_code == 403
    assert client.post("/api/account/register", json=credentials).is_success
    first = dict(client.cookies)
    client.cookies.clear()
    client.get("/api/workspace")
    assert client.post("/api/account/login", json=credentials).is_success
    assert client.delete("/api/sessions/others").json() == {"removed": 1}
    assert client.get("/api/workspace").json()["username"] == "Station7"
    with store.connect() as db:
        assert store.identity(db, first[store.COOKIE]) is None


def test_browser_isolation_headers(client):
    response = client.get("/api/workspace")
    assert response.headers["cross-origin-resource-policy"] == "same-origin"
    assert response.headers["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
    assert "no-store" in response.headers["cache-control"]
    assert "geolocation=()" in response.headers["permissions-policy"]


def test_installation_lease_is_exclusive_and_released_on_error(isolated):
    from server import store

    with (
        store.exclusive_installation(),
        pytest.raises(RuntimeError, match="one TwinSpace server"),
        store.exclusive_installation(),
    ):
        pytest.fail("Second server acquired an active installation")
    with store.exclusive_installation():
        store.initialize()
        with store.connect(write=True) as db:
            db.execute("SELECT * FROM projects")


def test_disk_reserve_refuses_build_and_preserves_existing_work(client, monkeypatch):
    from test_studio import create

    pid = create(client)
    monkeypatch.setattr(config, "RESERVE_BYTES", 2**63)
    response = client.post("/api/projects")
    assert response.status_code == 507
    assert client.get("/api/projects/" + pid).is_success
    assert len(client.get("/api/workspace").json()["projects"]) == 1


def test_readiness_is_separate_from_liveness(client, monkeypatch):
    assert client.get("/api/ready").json() == {"status": "ready"}
    monkeypatch.setattr(config, "RESERVE_BYTES", 2**63)
    response = client.get("/api/ready")
    assert response.status_code == 503 and response.json() == {"status": "unavailable"}
    assert client.get("/api/health").status_code == 200


def test_throttling_is_enforced_per_installation(client):
    for _ in range(12):
        response = client.post(
            "/api/account/bad", json={"username": "Tester", "password": "Demo-password"}
        )
        assert response.status_code == 404
    assert (
        client.post(
            "/api/account/register", json={"username": "Tester", "password": "Demo-password"}
        ).status_code
        == 429
    )
