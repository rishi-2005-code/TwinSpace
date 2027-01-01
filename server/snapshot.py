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
