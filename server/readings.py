"""Optional, owner-scoped time series and revocable, write-only sensor keys."""

import hmac
import json
import secrets

from fastapi import APIRouter, Depends, Header, HTTPException

from .accounts import user
from .projects import owned
from .schemas import Reading
from .store import connect, digest, now

router = APIRouter(prefix="/api")


def require_sensor(row, pin):
    if not any(
        m["id"] == pin and m.get("state") == "sensor" for m in json.loads(row["studio"])["marks"]
    ):
        raise HTTPException(404, "Sensor pin not found.")


def add(db, pid, pin, value):
    stamp = now()
    prev = db.execute(
        "SELECT time FROM readings WHERE project=? AND pin=? ORDER BY id DESC LIMIT 1", (pid, pin)
    ).fetchone()
    if prev and stamp - prev[0] < 1000:
        raise HTTPException(429, "Wait a second between readings.", headers={"Retry-After": "1"})
    db.execute(
        "INSERT INTO readings(project,pin,time,value) VALUES (?,?,?,?)", (pid, pin, stamp, value)
    )
    db.execute(
        """DELETE FROM readings WHERE project=? AND pin=? AND id<=(
               SELECT id FROM readings WHERE project=? AND pin=? ORDER BY id DESC LIMIT 1 OFFSET 1000)""",
        (pid, pin, pid, pin),
    )
    return {"time": stamp, "value": value}


@router.post("/projects/{pid}/sensors/{pin}/key")
def issue(pid: str, pin: str, owner: str = Depends(user)):
    token = secrets.token_urlsafe(32)
    with connect(write=True) as db:
        require_sensor(owned(db, owner, pid), pin)
        db.execute("INSERT OR REPLACE INTO ingests VALUES (?,?,?)", (pid, pin, digest(token)))
    return {"token": token}


@router.delete("/projects/{pid}/sensors/{pin}/key", status_code=204)
def revoke(pid: str, pin: str, owner: str = Depends(user)):
    with connect(write=True) as db:
        require_sensor(owned(db, owner, pid), pin)
        db.execute("DELETE FROM ingests WHERE project=? AND pin=?", (pid, pin))


@router.post("/projects/{pid}/sensors/{pin}/values")
def manual(pid: str, pin: str, reading: Reading, owner: str = Depends(user)):
    with connect(write=True) as db:
        require_sensor(owned(db, owner, pid), pin)
        return add(db, pid, pin, reading.value)


@router.get("/projects/{pid}/sensors")
def values(pid: str, owner: str = Depends(user)):
    with connect() as db:
        row = owned(db, owner, pid)
        keys = {r[0] for r in db.execute("SELECT pin FROM ingests WHERE project=?", (pid,))}
        result = {}
        for mark in json.loads(row["studio"])["marks"]:
            if mark.get("state") != "sensor":
                continue
            pin = mark["id"]
            history = db.execute(
                """SELECT time,value FROM readings WHERE project=? AND pin=?
                                    ORDER BY id DESC LIMIT 64""",
                (pid, pin),
            )
            result[pin] = {"connected": pin in keys, "history": [dict(v) for v in history][::-1]}
        return result


@router.post("/ingest/{pid}/{pin}", status_code=201)
def ingest(pid: str, pin: str, reading: Reading, authorization: str = Header(default="")):
    with connect(write=True) as db:
        key = db.execute("SELECT digest FROM ingests WHERE project=? AND pin=?", (pid, pin)).fetchone()
        if (
            not authorization.startswith("Bearer ")
            or not key
            or not hmac.compare_digest(key[0], digest(authorization[7:]))
        ):
            raise HTTPException(401, "Invalid sensor key.")
        return add(db, pid, pin, reading.value)
