"""Project-scoped handovers with a point-in-time equipment snapshot and one receipt."""

import json
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field, StringConstraints, model_validator

from .accounts import user
from .collaboration import accessible, activity
from .schemas import Data, Id, Name, Studio
from .store import connect, now

router = APIRouter(prefix="/api/projects")

Minutes = Annotated[int, Field(strict=True, ge=0, le=1440)]
Units = Annotated[int, Field(strict=True, ge=0, le=100000000)]
Stamp = Annotated[int, Field(strict=True, ge=0, le=253402300799999)]


class Losses(Data):
    breakdown: Minutes
    setup: Minutes
    supply: Minutes
    quality: Minutes
    other: Minutes


class Production(Data):
    planned: Minutes
    losses: Losses
    cycle: float = Field(gt=0, le=86400, allow_inf_nan=False, strict=True)
    total: Units
    rejected: Units

    @model_validator(mode="after")
    def balanced(self):
        run = self.planned - sum(self.losses.model_dump().values())
        if not self.planned or run < 0:
            raise ValueError("Losses cannot exceed planned production time")
        if self.rejected > self.total:
            raise ValueError("Rejected units exceed output")
        if (not run and self.total) or self.cycle * self.total > 60 * run + 1e-8:
            raise ValueError("Ideal production time exceeds runtime")
        return self


class Handover(Data):
    id: Id
    revision: int = Field(ge=0, strict=True)
    start: Stamp
    end: Stamp
    utcOffset: int = Field(ge=-720, le=840, strict=True)
    line: Name
    fromTeam: Name
    toTeam: Name
    notes: Annotated[str, StringConstraints(min_length=1, max_length=1600, strip_whitespace=True)]
    production: Production | None = None

    @model_validator(mode="after")
    def elapsed(self):
        if not 60000 <= self.end - self.start <= 86400000:
            raise ValueError("A completed shift must be between one minute and 24 hours")
        if self.production and self.production.planned * 60000 > self.end - self.start:
            raise ValueError("Planned production time exceeds the shift")
        return self


class Receipt(Data):
    name: Name


def shift_day(now: int, offset: int) -> str:
    return (datetime.fromtimestamp(now / 1000, UTC) + timedelta(minutes=offset)).date().isoformat()


def capture(db, pid, studio, stamp, offset):
    """Read state inside the same transaction as the handover. Match siteStations in the studio."""
    day = shift_day(stamp, offset)
    totals = dict(stations=0, open=0, overdue=0, findings=0, alarms=0, gaps=0)
    flags = []
    weight = {"low": 0, "normal": 1, "high": 2, "critical": 3}

    def by_due(order):
        return order.due, -weight[order.priority], order.id

    for pin in studio.marks:
        if pin.kind != "pin" or not (pin.asset or pin.state in {"sensor", "check"}):
            continue
        totals["stations"] += 1
        orders = pin.asset.orders if pin.asset else []
        linked = {order.followUpOf for order in orders if order.followUpOf}
        findings = sorted(
            [o for o in orders if o.result == "attention" and o.id not in linked], key=by_due
        )
        work = sorted([o for o in orders if o.status != "closed"], key=by_due)
        late = [o for o in work if o.due < day]
        due = [o for o in work if o.due == day]
        failed = [o for o in work if any(c.state == "failed" for c in o.checks)]
        totals["open"] += len(work)
        totals["overdue"] += len(late)
        totals["findings"] += len(findings)
        reasons = []
        reading = None
        gap = None
        if pin.state == "sensor":
            sample = db.execute(
                """SELECT COALESCE(observed,time) AS time,value FROM readings
            WHERE project=? AND pin=? ORDER BY id DESC LIMIT 1""",
                (pid, pin.id),
            ).fetchone()
            if not sample:
                gap = "No reading"
            else:
                reading = {**dict(sample), "unit": pin.unit}
                value = sample["value"]
                if pin.staleMinutes and stamp - sample["time"] > pin.staleMinutes * 60000:
                    gap = "Stale reading"
                if (pin.low is not None and value < pin.low) or (
                    pin.high is not None and value > pin.high
                ):
                    totals["alarms"] += 1
                    reasons.append("Last value outside limits" if gap else "Reading outside limits")
        if failed:
            reasons.append("Failed inspection checks")
        if findings:
            reasons.append("Corrective work needed")
        if late:
            reasons.append(f"{len(late)} overdue")
        if any(o.priority == "critical" for o in work):
            reasons.append("Critical work open")
        urgent = bool(reasons)
        if gap:
            reasons.append(gap)
            totals["gaps"] += 1
        if pin.state == "check":
            reasons.append("Inspection requested")
        if due:
            reasons.append(f"{len(due)} due today")
        if any(not o.assignee for o in work):
            reasons.append("Unassigned work")
        if not reasons:
            continue
        action = next(iter(failed or late or findings or work), None)
        rank = max(
            [weight[pin.asset.criticality] if pin.asset else 1] + [weight[o.priority] for o in work]
        )
        tag = pin.asset.tag if pin.asset else pin.label
        flags.append(
            (
                (not urgent, -rank, work[0].due if work else "~", tag.lower(), pin.id),
                {
                    "pin": pin.id,
                    "tag": tag,
                    "label": pin.label,
                    "zone": pin.asset.zone if pin.asset else "",
                    "urgent": urgent,
                    "reasons": reasons,
                    "reading": reading,
                    "task": action.title if action else "",
                    "due": action.due if action and action.status != "closed" else "",
                    "assignee": action.assignee if action else "",
                },
            )
        )
    flags.sort(key=lambda pair: pair[0])
    return {**totals, "flagged": len(flags), "items": [item for _, item in flags[:24]]}


def actor_name(db, account):
    name = db.execute("SELECT username FROM owners WHERE id=?", (account,)).fetchone()[0]
    return name or "Guest"


def unpack(row):
    return {
        **json.loads(row["payload"]),
        "receipt": json.loads(row["receipt"]) if row["receipt"] else None,
    }


@router.get("/{pid}/shifts")
def entries(pid: str, before: int = Query(0, ge=0, le=2**53 - 1), account: str = Depends(user)):
    with connect() as db:
        db.execute("BEGIN")
        accessible(db, account, pid)
        count, received = db.execute(
            "SELECT COUNT(*),COUNT(receipt) FROM shifts WHERE project=?", (pid,)
        ).fetchone()
        records = db.execute(
            """SELECT payload,receipt FROM shifts WHERE project=? AND sequence<?
            ORDER BY sequence DESC LIMIT 51""",
            (pid, before or count + 1),
        ).fetchall()
        items = [unpack(r) for r in records[:50]]
        return {
            "total": count,
            "version": count + received,
            "before": items[-1]["sequence"] if len(records) > 50 else None,
            "items": items,
        }


@router.post("/{pid}/shifts")
def handover(pid: str, entry: Handover, account: str = Depends(user)):
    with connect(write=True) as db:
        row = accessible(db, account, pid, "editor")
        actor = actor_name(db, account)
        prev = db.execute(
            "SELECT payload,receipt FROM shifts WHERE project=? AND shift=?", (pid, entry.id)
        ).fetchone()
        if prev:
            existing = unpack(prev)
            if existing["input"] == entry.model_dump() and existing["actor"] == actor:
                return existing
            raise HTTPException(409, "This shift ID was already used. Refresh the shift log.")
        if row["status"] != "ready" or row["revision"] != entry.revision:
            raise HTTPException(409, "The twin changed. Reopen the project before saving the handover.")
        stamp = now()
        if entry.end > stamp:
            raise HTTPException(422, "The handover must describe a completed shift.")
        line = " ".join(entry.line.lower().split())
        overlap = db.execute(
            """SELECT 1 FROM shifts WHERE project=? AND line=?
            AND end>? AND start<? LIMIT 1""",
            (pid, line, entry.start, entry.end),
        ).fetchone()
        if overlap:
            raise HTTPException(409, "Another shift overlaps this time on the same line.")
        seq = db.execute(
            "SELECT COALESCE(MAX(sequence),0)+1 FROM shifts WHERE project=?", (pid,)
        ).fetchone()[0]
        snapshot = capture(db, pid, Studio.model_validate_json(row["studio"]), stamp, entry.utcOffset)
        record = {
            "sequence": seq,
            "actor": actor,
            "time": stamp,
            "input": entry.model_dump(),
            "snapshot": snapshot,
        }
        db.execute(
            """INSERT INTO shifts(project,sequence,shift,line,start,end,payload)
            VALUES (?,?,?,?,?,?,?)""",
            (pid, seq, entry.id, line, entry.start, entry.end, json.dumps(record)),
        )
        activity(
            db,
            pid,
            account,
            "handover",
            f"Shift {seq} · {entry.line} · {snapshot['flagged']} equipment flags",
        )
        return {**record, "receipt": None}


@router.post("/{pid}/shifts/{sid}/receive")
def receive(pid: str, sid: Id, details: Receipt, account: str = Depends(user)):
    with connect(write=True) as db:
        accessible(db, account, pid, "editor")
        row = db.execute(
            "SELECT payload,receipt FROM shifts WHERE project=? AND shift=?", (pid, sid)
        ).fetchone()
        if not row:
            raise HTTPException(404, "Handover not found.")
        entry = unpack(row)
        actor = actor_name(db, account)
        if old := entry["receipt"]:
            if old["actor"] == actor and old["name"] == details.name:
                return entry
            raise HTTPException(409, "The incoming shift already acknowledged this handover.")
        receipt = {"name": details.name, "time": max(entry["time"], now()), "actor": actor}
        db.execute(
            "UPDATE shifts SET receipt=? WHERE project=? AND shift=?", (json.dumps(receipt), pid, sid)
        )
        activity(
            db,
            pid,
            account,
            "receipt",
            f"Received shift {entry['sequence']} · {entry['input']['line']}",
        )
        return {**entry, "receipt": receipt}
