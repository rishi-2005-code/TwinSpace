import json
from pathlib import Path

import pytest

from server import snapshot, store
from server.manage import main


def build_fixture():
    store.initialize()
    pid = "a" * 32
    with store.connect(write=True) as db:
        db.execute("INSERT INTO owners(id,created) VALUES('staff',1)")
        db.execute(
            """INSERT INTO projects(id,owner,name,category,created,updated,status,stage,photos,studio)
        VALUES (?,'staff','Station','Industrial',1,1,'ready','Ready',?,?)""",
            (pid, json.dumps([{"id": 0, "width": 640, "height": 480}]), json.dumps(store.EMPTY)),
        )
    project = store.project_folder(pid)
    for name in (
        "images/000.jpg",
        "thumbs/000.jpg",
        "output/model.glb",
        "output/cloud.ply",
        "work/internal.bin",
    ):
        path = project / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(("test " + name).encode())
    return project


def test_offline_snapshot_includes_only_durable_files(isolated: Path):
    project = build_fixture()
    out = isolated.parent / "backup.tsbackup"
    main(["backup", str(out)])
    manifest = json.loads((out / "manifest.json").read_text())
    assert len(manifest["files"]) == 5
    assert not (out / "projects" / project.name / "work").exists()
    assert (
        out / "projects" / project.name / "output/model.glb"
    ).read_bytes() == b"test output/model.glb"
    assert (out.stat().st_mode & 0o077) == 0
    with pytest.raises(ValueError, match="already exist"):
        snapshot.snapshot(out)
    with pytest.raises(ValueError, match="outside"):
        snapshot.snapshot(isolated / "bad")


def test_snapshot_respects_lease_and_rolls_back_missing_data(isolated):
    project = build_fixture()
    out = isolated.parent / "bad.tsbackup"
    with store.exclusive_installation(), pytest.raises(RuntimeError):
        snapshot.snapshot(out)
    (project / "thumbs/000.jpg").write_bytes(b"")
    with pytest.raises(ValueError, match="empty"):
        snapshot.snapshot(out)
    assert not out.exists()


def test_verification_detects_file_and_inventory_damage(isolated):
    project = build_fixture()
    out = isolated.parent / "archive"
    snapshot.snapshot(out)
    assert len(snapshot.verify(out)) == 5
    photo = out / "projects" / project.name / "images/000.jpg"
    photo.write_bytes(b"changed")
    with pytest.raises(ValueError, match="checksum"):
        snapshot.verify(out)
    manifest = out / "manifest.json"
    data = json.loads(manifest.read_text())
    del data["files"][photo.relative_to(out).as_posix()]
    manifest.write_text(json.dumps(data))
    with pytest.raises(ValueError, match="records"):
        snapshot.verify(out)
    (out / "studio.db").write_bytes(b"bad")
    with pytest.raises(ValueError, match="Database checksum"):
        snapshot.verify(out)


def test_restore_is_separate_preserves_payload_and_invalidates_named_sessions(isolated):
    import sqlite3
    from contextlib import closing

    project = build_fixture()
    with store.connect(write=True) as db:
        db.execute("UPDATE owners SET username='lead' WHERE id='staff'")
        store.start_session(db, "staff", None)
        db.execute("INSERT INTO ingests VALUES(?,?,?)", (project.name, "pump", "dummy-digest"))
    src, restored = isolated.parent / "archive", isolated.parent / "restored"
    snapshot.snapshot(src)
    result = snapshot.restore(src, restored)
    assert result == {"restored": 5, "sessions_revoked": 1, "device_keys_revoked": 1}
    assert (
        restored / "projects" / project.name / "images/000.jpg"
    ).read_bytes() == b"test images/000.jpg"
    with closing(sqlite3.connect(restored / "studio.db")) as db:
        assert db.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM ingests").fetchone()[0] == 0
        assert db.execute("SELECT username FROM owners").fetchone()[0] == "lead"
    assert len(snapshot.verify(src)) == 5
    with pytest.raises(ValueError, match="already exist"):
        snapshot.restore(src, isolated)
    with store.connect() as db:
        assert db.execute("SELECT COUNT(*) FROM ingests").fetchone()[0] == 1
