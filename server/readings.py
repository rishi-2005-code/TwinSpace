"""Optional, project-scoped time series and revocable, write-only sensor keys."""

import hmac
import json
import secrets

from fastapi import APIRouter, Depends, Header, HTTPException, Response

from .accounts import user
from .collaboration import accessible, activity
from .projects import owned
from .schemas import DeviceReading, Reading, ReadingBatch
from .store import connect, digest, now

router = APIRouter(prefix="/api")


def require_sensor(row, pin):
    if not any(
        m["id"] == pin and m.get("state") == "sensor" for m in json.loads(row["studio"])["marks"]
    ):
        raise HTTPException(404, "Sensor pin not found.")


def trim_history(db, pid, pin):
    db.execute(
        """DELETE FROM readings WHERE project=? AND pin=? AND id<=(
               SELECT id FROM readings WHERE project=? AND pin=? ORDER BY id DESC LIMIT 1 OFFSET 1000)""",
        (pid, pin, pid, pin),
    )


def add(db, pid, pin, value, source="manual", event=None, observed=None):
    stamp = now()
    prev = db.execute(
        "SELECT time,COALESCE(observed,time) FROM readings WHERE project=? AND pin=? ORDER BY id DESC LIMIT 1",
        (pid, pin),
    ).fetchone()
    measured = stamp if observed is None else observed
    if measured > stamp or measured < stamp - 86400000:
        raise HTTPException(422, "Observation time must be within the past 24 hours.")
    if prev and stamp - prev[0] < 1000:
        raise HTTPException(429, "Wait a second between readings.", headers={"Retry-After": "1"})
    if prev and measured <= prev[1]:
        raise HTTPException(409, "This observation is older than the latest stored measurement.")
    db.execute(
        "INSERT INTO readings(project,pin,time,value,source,event,observed) VALUES (?,?,?,?,?,?,?)",
        (pid, pin, stamp, value, source, event, observed),
    )
    trim_history(db, pid, pin)
    return {"time": measured, "value": value, "received": stamp}


@router.post("/projects/{pid}/sensors/import", status_code=201)
def import_observations(pid: str, batch: ReadingBatch, owner: str = Depends(user)):
    """Append a reviewed historian export without mixing it with a concurrent feed."""
    with connect(write=True) as db:
        row = accessible(db, owner, pid, "editor")
        if row["status"] != "ready" or row["revision"] != batch.revision:
            raise HTTPException(409, "The twin changed. Reopen the project and review the file again.")
        sensors = {
            m["id"]: m
            for m in json.loads(row["studio"])["marks"]
            if m["kind"] == "pin" and m["state"] == "sensor"
        }
        received = now()
        retire = 0
        count = 0
        for series in batch.series:
            pin = sensors.get(series.pin)
            if not pin or pin.get("unit", "") != series.unit:
                raise HTTPException(422, "Check every sensor and unit against the current project.")
            if series.samples[-1].time > received:
                raise HTTPException(422, "An observation is in the future. Check the timezone.")
            previous = db.execute(
                """SELECT COALESCE(observed,time) FROM readings WHERE project=? AND pin=?
                ORDER BY id DESC LIMIT 1""",
                (pid, series.pin),
            ).fetchone()
            if series.previous != (previous[0] if previous else None):
                raise HTTPException(
                    409, "New readings arrived. Review the file again before importing."
                )
            stored = db.execute(
                "SELECT count(*) FROM readings WHERE project=? AND pin=?", (pid, series.pin)
            ).fetchone()[0]
            retire += max(0, stored + len(series.samples) - 1000)
            count += len(series.samples)
        if retire != batch.retire:
            raise HTTPException(409, "The retention count changed. Review the file again.")
        for series in batch.series:
            db.executemany(
                """INSERT INTO readings(project,pin,time,value,source,observed)
                   VALUES (?,?,?,?,'import',?)""",
                ((pid, series.pin, received, item.value, item.time) for item in series.samples),
            )
            trim_history(db, pid, series.pin)
        activity(
            db,
            pid,
            owner,
            "reading",
            f"Imported {count} observations across {len(batch.series)} sensors. Retired {retire} oldest readings.",
        )
        return {"imported": count, "retired": retire, "received": received}


@router.post("/projects/{pid}/sensors/{pin}/key")
def issue(pid: str, pin: str, owner: str = Depends(user)):
    token = secrets.token_urlsafe(32)
    with connect(write=True) as db:
        require_sensor(owned(db, owner, pid), pin)
        db.execute("INSERT OR REPLACE INTO ingests VALUES (?,?,?)", (pid, pin, digest(token)))
        activity(db, pid, owner, "device", "Issued sensor write key")
    return {"token": token}


@router.delete("/projects/{pid}/sensors/{pin}/key", status_code=204)
def revoke(pid: str, pin: str, owner: str = Depends(user)):
    with connect(write=True) as db:
        require_sensor(owned(db, owner, pid), pin)
        db.execute("DELETE FROM ingests WHERE project=? AND pin=?", (pid, pin))
        activity(db, pid, owner, "device", "Revoked sensor write key")


@router.post("/projects/{pid}/sensors/{pin}/values")
def manual(pid: str, pin: str, reading: Reading, owner: str = Depends(user)):
    with connect(write=True) as db:
        require_sensor(accessible(db, owner, pid, "editor"), pin)
        result = add(db, pid, pin, reading.value)
        activity(db, pid, owner, "reading", "Recorded a manual sensor reading")
        return result


@router.get("/projects/{pid}/sensors")
def values(pid: str, owner: str = Depends(user), full: bool = False, sensor: str | None = None):
    with connect() as db:
        row = accessible(db, owner, pid)
        if sensor is not None:
            require_sensor(row, sensor)
        keys = {r[0] for r in db.execute("SELECT pin FROM ingests WHERE project=?", (pid,))}
        result = {}
        for mark in json.loads(row["studio"])["marks"]:
            if mark.get("state") != "sensor" or (sensor is not None and mark["id"] != sensor):
                continue
            pin = mark["id"]
            history = db.execute(
                """SELECT COALESCE(observed,time) AS time,time AS received,value,source FROM readings WHERE project=? AND pin=?
                                    ORDER BY id DESC LIMIT ?""",
                (pid, pin, 1000 if full else 64),
            )
            result[pin] = {"connected": pin in keys, "history": [dict(v) for v in history][::-1]}
        return result


@router.post("/ingest/{pid}/{pin}", status_code=201)
def ingest(
    pid: str,
    pin: str,
    reading: DeviceReading,
    response: Response,
    authorization: str = Header(default=""),
):
    with connect(write=True) as db:
        key = db.execute("SELECT digest FROM ingests WHERE project=? AND pin=?", (pid, pin)).fetchone()
        if (
            not authorization.startswith("Bearer ")
            or not key
            or not hmac.compare_digest(key[0], digest(authorization[7:]))
        ):
            raise HTTPException(401, "Invalid sensor key.")
        # Scope duplicate detection to this specific credential generation.
        event = digest(key[0] + ":" + reading.eventId) if reading.eventId else None
        if event:
            saved = db.execute(
                "SELECT time,value,observed FROM readings WHERE project=? AND pin=? AND event=?",
                (pid, pin, event),
            ).fetchone()
            if saved:
                if saved["value"] != reading.value or saved["observed"] != reading.observedAt:
                    raise HTTPException(409, "This event ID was used for a different reading.")
                response.status_code = 200
                return {
                    "time": saved["observed"] if saved["observed"] is not None else saved["time"],
                    "value": saved["value"],
                    "received": saved["time"],
                }
        return add(db, pid, pin, reading.value, "device", event, reading.observedAt)
