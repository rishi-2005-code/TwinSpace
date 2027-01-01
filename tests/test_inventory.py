import sqlite3
from contextlib import closing

import pytest

from server import inventory, store


def test_inventory_tracks_only_durable_project_payload(client):
    from test_studio import create

    pid = create(client)
    with closing(sqlite3.connect(store.DATABASE)) as db:
        paths = inventory.check_database(db)
        assert len(paths) == 4
        assert all(inventory.regular_file(store.DATA, name).is_file() for name in paths)
        db.execute("UPDATE projects SET status='ready' WHERE id=?", (pid,))
        paths = inventory.check_database(db)
        assert f"projects/{pid}/output/model.glb" in paths
        with pytest.raises(ValueError, match="Missing"):
            inventory.regular_file(store.DATA, f"projects/{pid}/output/cloud.ply")


def test_inventory_disallows_unexpected_paths(tmp_path):
    (tmp_path / "entry").write_text("payload")
    (tmp_path / "alias").symlink_to(tmp_path / "entry")
    for path in ("../entry", "/etc/passwd", "alias", "work//data", "./entry"):
        with pytest.raises(ValueError):
            inventory.regular_file(tmp_path, path)


def test_operator_inventory_omits_sensitive_fields(isolated, capsys):
    import json

    from server.manage import main

    store.initialize()
    main(["check"])
    assert json.loads(capsys.readouterr().out) == {
        "projects": 0,
        "unfinished": 0,
        "files": 0,
        "payload_bytes": 0,
    }
