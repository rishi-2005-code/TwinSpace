"""Small transactional store. Photo and model bytes stay outside the web root."""

import hashlib
import json
import secrets
import shutil
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

from . import config
from .config import DATA

DATABASE = DATA / "studio.db"
PROJECTS = DATA / "projects"
COOKIE = "twinspace_session"
EMPTY = {"marks": [], "scale": None, "unit": "m"}


def storage_available(required: int = 0) -> bool:
    """A configurable disk floor. Actual I/O can still fail after preflight."""
    return not config.RESERVE_BYTES or shutil.disk_usage(DATA).free >= config.RESERVE_BYTES + required


def now() -> int:
    return int(time.time() * 1000)


def digest(token: str):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@contextmanager
def exclusive_installation():
    """Lease the scheduler on a separate DB, leaving normal writes available."""
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    lease = sqlite3.connect(DATA / ".scheduler.db", timeout=0)
    try:
        try:
            lease.execute("BEGIN EXCLUSIVE")
        except sqlite3.OperationalError as exc:
            raise RuntimeError(
                "Cannot acquire the installation lock. Run one TwinSpace server per volume."
            ) from exc
        yield
    finally:
        lease.close()


@contextmanager
def connect(*, write=False):
    db = sqlite3.connect(DATABASE, timeout=12)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        if write:
            db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.close()


def initialize():
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    PROJECTS.mkdir(exist_ok=True)
    with connect() as db:
        db.executescript("""
          PRAGMA journal_mode=WAL;
          CREATE TABLE IF NOT EXISTS owners (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE COLLATE NOCASE,
            password TEXT,
            created INTEGER NOT NULL
          );
          CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            owner TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
            expires INTEGER NOT NULL
          );
          CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            owner TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            created INTEGER NOT NULL,
            updated INTEGER NOT NULL,
            status TEXT NOT NULL,
            stage TEXT NOT NULL,
            progress INTEGER NOT NULL DEFAULT 0,
            photos TEXT NOT NULL,
            result TEXT,
            error TEXT,
            studio TEXT NOT NULL,
            revision INTEGER NOT NULL DEFAULT 0,
            attempt INTEGER NOT NULL DEFAULT 0
          );
          CREATE INDEX IF NOT EXISTS owner_updated ON projects(owner,updated DESC);
          CREATE INDEX IF NOT EXISTS job_order ON projects(status,updated);
          CREATE TABLE IF NOT EXISTS members (
            project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            member TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
            role TEXT NOT NULL CHECK(role IN ('viewer', 'editor')),
            PRIMARY KEY(project,member)
          );
          CREATE INDEX IF NOT EXISTS member_projects ON members(member,project);
          CREATE TABLE IF NOT EXISTS activity (
            id INTEGER PRIMARY KEY,
            project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            time INTEGER NOT NULL,
            actor TEXT NOT NULL,
            action TEXT NOT NULL,
            summary TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS project_activity ON activity(project,id DESC);
          CREATE TABLE IF NOT EXISTS shifts (
            project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            sequence INTEGER NOT NULL,
            shift TEXT NOT NULL,
            line TEXT NOT NULL,
            start INTEGER NOT NULL,
            end INTEGER NOT NULL,
            payload TEXT NOT NULL,
            receipt TEXT,
            PRIMARY KEY(project,sequence),
            UNIQUE(project,shift)
          );
          CREATE INDEX IF NOT EXISTS shift_times ON shifts(project,line,end,start);
          CREATE TABLE IF NOT EXISTS ingests (
            project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            pin TEXT NOT NULL,
            digest TEXT NOT NULL,
            PRIMARY KEY(project,pin)
          );
          CREATE TABLE IF NOT EXISTS readings (
            id INTEGER PRIMARY KEY,
            project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            pin TEXT NOT NULL,
            time INTEGER NOT NULL,
            value REAL NOT NULL
          );
          CREATE INDEX IF NOT EXISTS pin_readings ON readings(project,pin,id DESC);
        """)
        # Add provenance without guessing how prior readings were entered.
        columns = {row["name"] for row in db.execute("PRAGMA table_info(readings)")}
        if "source" not in columns:
            db.execute("ALTER TABLE readings ADD COLUMN source TEXT NOT NULL DEFAULT 'unknown'")
        if "observed" not in columns:
            db.execute("ALTER TABLE readings ADD COLUMN observed INTEGER")
        if "event" not in columns:
            db.execute("ALTER TABLE readings ADD COLUMN event TEXT")
        db.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS reading_events ON readings(project,pin,event) WHERE event IS NOT NULL"
        )
        db.execute("DELETE FROM sessions WHERE expires<=?", (now(),))


def start_session(db, owner: str, old: str | None):
    token = secrets.token_urlsafe(32)
    if old:
        db.execute("DELETE FROM sessions WHERE token=?", (digest(old),))
    db.execute(
        "INSERT INTO sessions VALUES (?,?,?)",
        (digest(token), owner, now() + 1000 * config.SESSION_SECONDS),
    )
    return token


def identity(db, token: str | None):
    if not token:
        return None
    return db.execute(
        """
        SELECT o.id, o.username FROM owners o JOIN sessions s ON s.owner=o.id
        WHERE s.token=? AND s.expires>?""",
        (digest(token), now()),
    ).fetchone()


def project_folder(pid: str) -> Path:
    if len(pid) != 32 or not all(c in "0123456789abcdef" for c in pid):
        raise ValueError("Invalid project identifier")
    return PROJECTS / pid


def public_project(row: sqlite3.Row):
    fields = (
        "id",
        "name",
        "category",
        "created",
        "updated",
        "status",
        "stage",
        "progress",
        "error",
        "revision",
    )
    return {
        **{k: row[k] for k in fields},
        "role": row["role"],
        "photos": [{k: p[k] for k in ("id", "width", "height")} for p in json.loads(row["photos"])],
        "result": json.loads(row["result"]) if row["result"] else None,
        "studio": json.loads(row["studio"]),
    }


def update_job(pid: str, attempt: int, **fields):
    """Late output from a cancelled or superseded worker is discarded."""
    sql = ",".join(f"{col}=?" for col in fields)
    with connect(write=True) as db:
        db.execute(
            f"UPDATE projects SET {sql} WHERE id=? AND attempt=? AND status='processing'",
            (*fields.values(), pid, attempt),
        )
