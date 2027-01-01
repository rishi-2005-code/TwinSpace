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
