"""Exercise local operator commands on a disposable database."""

import pytest

from server import config, manage, store


def input_password(monkeypatch, first, second=None):
    it = iter([first, first if second is None else second])
    monkeypatch.setattr(manage.getpass, "getpass", lambda _: next(it))


def test_provision_closed_installation(client, monkeypatch, capsys):
    monkeypatch.setattr(config, "ALLOW_REGISTRATION", False)
    password = "Unique-factory-test"
    input_password(monkeypatch, password)
    manage.main(["create-user", "Engineer"])
    input_password(monkeypatch, password)
    with pytest.raises(SystemExit):
        manage.main(["create-user", "ENGINEER"])
    assert password not in str(capsys.readouterr())
    with store.connect() as db:
        row = db.execute("SELECT password FROM owners WHERE username='engineer'").fetchone()
        assert row[0].startswith("$argon2")
    assert client.post(
        "/api/account/login", json={"username": "Engineer", "password": password}
    ).is_success


def test_no_password_disclosure(monkeypatch, capsys):
    for first, second in [("short", "short"), ("Long-but-wrong", "Does-not-match")]:
        input_password(monkeypatch, first, second)
        with pytest.raises(SystemExit):
            manage.main(["create-user", "Engineer"])
        assert first not in str(capsys.readouterr())


def test_reset_revokes_access_but_retains_projects(client, monkeypatch):
    from test_studio import create

    old = {"username": "Manager", "password": "First-test-password"}
    assert client.post("/api/account/register", json=old).is_success
    project = create(client)
    input_password(monkeypatch, "Replacement-test-pass")
    manage.main(["reset-password", "manager"])
    assert client.get("/api/projects/" + project).status_code == 401
    assert client.get("/api/workspace").json()["projects"] == []
    assert client.post("/api/account/login", json=old).status_code == 401
    assert client.post(
        "/api/account/login", json={**old, "password": "Replacement-test-pass"}
    ).is_success
    assert client.get("/api/projects/" + project).is_success
