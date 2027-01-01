"""Integrity checks shared by the offline operator and recovery tools."""

import json
import re
import sqlite3
from pathlib import Path

from .schemas import Studio


def project_files(db: sqlite3.Connection):
    """Derive the exact durable files from database rows, ignoring scratch files."""
    for pid, raw, studio, status in db.execute(
        "SELECT id,photos,studio,status FROM projects ORDER BY id"
    ):
        if not re.fullmatch("[a-f0-9]{32}", pid):
            raise ValueError("Invalid project directory identifier")
        try:
            photos = json.loads(raw)
            Studio.model_validate_json(studio).validate_sources(photos)
            if not (1 <= len(photos) <= 80) or any(p["id"] != i for i, p in enumerate(photos)):
                raise ValueError
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"Invalid project data in {pid}") from exc
        for index in range(len(photos)):
            for folder in ("images", "thumbs"):
                yield f"projects/{pid}/{folder}/{index:03d}.jpg"
        if status == "ready":
            yield f"projects/{pid}/output/model.glb"
            yield f"projects/{pid}/output/cloud.ply"


def check_database(db: sqlite3.Connection):
    if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
        raise ValueError("SQLite integrity check failed")
    if db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("SQLite foreign key check failed")
    return sorted(project_files(db))


def regular_file(root: Path, name: str):
    target = root
    for part in name.split("/"):
        if part in {"", ".", ".."} or "\\" in part:
            raise ValueError("Invalid relative path")
        target = target / part
        if target.is_symlink():
            raise ValueError(f"Unexpected symbolic link at {name}")
    if not target.is_file() or target.stat().st_size == 0:
        raise ValueError(f"Missing or empty file at {name}")
    return target


def inspect(root: Path):
    """Run this with the server stopped for an unchanging set of project files."""
    from contextlib import closing

    database = regular_file(root, "studio.db")
    with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as db:
        paths = check_database(db)
        count = db.execute("SELECT count(*) FROM projects").fetchone()[0]
        queued = db.execute(
            "SELECT count(*) FROM projects WHERE status IN ('processing','queued')"
        ).fetchone()[0]
    total = sum(regular_file(root, name).stat().st_size for name in paths)
    return {"projects": count, "unfinished": queued, "files": len(paths), "payload_bytes": total}
