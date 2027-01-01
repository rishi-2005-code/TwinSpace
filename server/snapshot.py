"""Offline copies for disaster recovery. Never serve the output as web content."""

import hashlib
import json
import shutil
import sqlite3
import tempfile
from contextlib import closing, contextmanager
from pathlib import Path

from . import store
from .inventory import check_database, regular_file

FORMAT = "twinspace-installation-v1"


def fingerprint(path: Path) -> dict:
    with path.open("rb") as f:
        return {"size": path.stat().st_size, "sha256": hashlib.file_digest(f, "sha256").hexdigest()}


@contextmanager
def destination(target: Path, source: Path):
    """Stage next to the destination, then expose the complete directory in one rename."""
    if target.is_symlink() or target.exists():
        raise ValueError("Choose a new destination. It must not already exist.")
    target = target.resolve()
    if target.is_relative_to(source.resolve()):
        raise ValueError("The destination must be outside the source directory.")
    with tempfile.TemporaryDirectory(dir=target.parent, prefix=".twinspace-") as tmp:
        root = Path(tmp)
        yield root
        if target.exists() or target.is_symlink():
            raise ValueError("Destination appeared during copying.")
        root.rename(target)


def copy_file(source: Path, output: Path, name: str):
    src = regular_file(source, name)
    dst = output / name
    dst.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    shutil.copyfile(src, dst)
    return dst


def snapshot(target: Path):
    with store.exclusive_installation(), destination(target, store.DATA) as root:
        source = regular_file(store.DATA, "studio.db")
        dbfile = root / "studio.db"
        with (
            closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as live,
            closing(sqlite3.connect(dbfile)) as output,
        ):
            live.backup(output)
            output.execute("PRAGMA journal_mode=DELETE")
            paths = check_database(output)
        files = {"studio.db": fingerprint(dbfile)}
        for path in paths:
            files[path] = fingerprint(copy_file(store.DATA, root, path))
        manifest = {"format": FORMAT, "created": store.now(), "files": files}
        (root / "manifest.json").write_text(
            json.dumps(manifest, sort_keys=True, indent=2) + "\n", encoding="utf-8"
        )
    return {"files": len(files), "bytes": sum(row["size"] for row in files.values())}


def verify(root: Path):
    """Cross-check both the manifest and SQLite's own project inventory."""
    root = root.resolve()
    manifest_path = regular_file(root, "manifest.json")
    if manifest_path.stat().st_size > 128 * 1024 * 1024:
        raise ValueError("Unexpectedly large snapshot inventory")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if (
        not isinstance(manifest, dict)
        or manifest.get("format") != FORMAT
        or not isinstance(manifest.get("files"), dict)
    ):
        raise ValueError("Unsupported snapshot format")
    files = manifest["files"]
    database = regular_file(root, "studio.db")
    if fingerprint(database) != files.get("studio.db"):
        raise ValueError("Database checksum mismatch")
    with closing(sqlite3.connect(database.as_uri() + "?immutable=1&mode=ro", uri=True)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        paths = check_database(db)
    if set(files) != {"studio.db", *paths}:
        raise ValueError("Manifest does not match project records")
    for name in paths:
        if fingerprint(regular_file(root, name)) != files[name]:
            raise ValueError(f"File checksum mismatch at {name}")
    return files


def restore(source: Path, target: Path):
    """Build a new data directory. Do not revive revoked accounts' sessions or device keys."""
    source = source.resolve()
    files = verify(source)
    with destination(target, source) as root:
        for name, expected in files.items():
            if fingerprint(copy_file(source, root, name)) != expected:
                raise ValueError(f"Snapshot changed during restore at {name}")
        with closing(sqlite3.connect(root / "studio.db")) as db:
            db.execute("PRAGMA trusted_schema=OFF")
            with db:
                revoked = db.execute(
                    "DELETE FROM sessions WHERE owner IN (SELECT id FROM owners WHERE username IS NOT NULL)"
                ).rowcount
                devices = db.execute("DELETE FROM ingests").rowcount
            check_database(db)
        (root / "projects").mkdir(mode=0o700, exist_ok=True)
    return {"restored": len(files), "sessions_revoked": revoked, "device_keys_revoked": devices}
