"""Authenticated team access and a bounded, transactional project activity log."""

import json
import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from .accounts import user
from .schemas import Change, Grant, Pin, Studio, WorkOrder
from .store import connect, now

router = APIRouter(prefix="/api/projects")
levels = {"viewer": 0, "editor": 1, "owner": 2}


def accessible(db, account: str, pid: str, role="viewer") -> sqlite3.Row:
    row = db.execute(
        """SELECT p.*,CASE WHEN p.owner=? THEN 'owner' ELSE m.role END AS role
           FROM projects p LEFT JOIN members m ON p.id=m.project AND m.member=?
           WHERE p.id=? AND (p.owner=? OR m.member IS NOT NULL)""",
        (account, account, pid, account),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Project not found.")
    if levels[row["role"]] < levels[role]:
        raise HTTPException(403, "Your project role does not allow this action.")
    return row


def activity(db, pid, actor, action, summary):
    name = db.execute("SELECT username FROM owners WHERE id=?", (actor,)).fetchone()[0]
    db.execute(
        "INSERT INTO activity(project,time,actor,action,summary) VALUES(?,?,?,?,?)",
        (pid, now(), name or "Guest", action, summary[:320]),
    )
    db.execute(
        """DELETE FROM activity WHERE project=? AND id<=(
           SELECT id FROM activity WHERE project=? ORDER BY id DESC LIMIT 1 OFFSET 500)""",
        (pid, pid),
    )


def protect_records(row, studio: Studio):
    """Closing an order freezes the completed record. Only owners may retire an entire asset."""
    current = {m.id: m for m in studio.marks}
    for previous in json.loads(row["studio"])["marks"]:
        orders = (previous.get("asset") or {}).get("orders", [])
        if not orders:
            continue
        pin = current.get(previous["id"])
        if pin is None and row["role"] == "owner":
            continue
        if not isinstance(pin, Pin) or not pin.asset:
            raise HTTPException(403, "Only the owner can delete an asset with work records.")
        entries = {o.id: o.model_dump(mode="json") for o in pin.asset.orders}
        for order in orders:
            new = entries.get(order["id"])
            if new is None or new["created"] != order["created"]:
                raise HTTPException(409, "Work records cannot be removed or reassigned.")
            if order.get("followUpOf") != new["followUpOf"]:
                raise HTTPException(409, "Corrective work cannot be relinked.")
            if order["status"] == "closed" and new != WorkOrder.model_validate(order).model_dump(
                mode="json"
            ):
                raise HTTPException(409, "Completed work records cannot be edited.")
            if order["status"] == "active" and new["status"] == "open":
                raise HTTPException(409, "Work that has started cannot be set back to open.")


def describe_changes(row, change: Change) -> str:
    edits = []
    if change.name and change.name != row["name"]:
        edits.append("Renamed project")
    if change.category and change.category != row["category"]:
        edits.append("Changed category")
    if change.studio:
        # Hydrate defaults on both sides. An old project gaining new optional fields
        # has no inspection changes merely because a user adjusts its scale.
        before = Studio.model_validate_json(row["studio"]).model_dump(mode="json")
        if change.studio.scale != before["scale"] or change.studio.unit != before["unit"]:
            edits.append("Changed scale or units")
        if before["rooms"] != [room.model_dump(mode="json") for room in change.studio.rooms]:
            edits.append(f"Updated walkthrough · {len(change.studio.rooms)} rooms")
        prior_views = {v["id"]: v for v in before["views"]}
        for view in change.studio.views:
            old_view = prior_views.pop(view.id, None)
            if old_view is None:
                edits.append(f"Saved view · {view.name}")
            elif view.model_dump(mode="json") != old_view:
                edits.append(f"Updated view · {view.name}")
        for removed in prior_views.values():
            edits.append(f"Removed view · {removed['name']}")
        if (
            not prior_views
            and [v["id"] for v in before["views"]] != [v.id for v in change.studio.views]
            and {v["id"] for v in before["views"]} == {v.id for v in change.studio.views}
        ):
            edits.append("Reordered views")
        old = {m["id"]: m for m in before["marks"]}
        for mark in change.studio.marks:
            prior = old.pop(mark.id, None)
            if prior is None:
                edits.append(f"Added {mark.kind} · {mark.label}")
                continue
            data = mark.model_dump(mode="json")
            previous = (prior.get("asset") or {}).get("orders", [])
            current = (data.get("asset") or {}).get("orders", [])
            if previous != current:
                old_orders = {order["id"]: order for order in previous}
                for order in current:
                    if order != old_orders.get(order["id"]):
                        summary = f"{mark.label} · {order['title']} ({order['status']})"
                        checks = order["checks"]
                        if checks:
                            complete = sum(c["state"] != "pending" for c in checks)
                            failed = sum(c["state"] == "failed" for c in checks)
                            summary += f" · {complete}/{len(checks)} checked · {failed} failed"
                        if order["followUpOf"]:
                            summary += " · Corrective work"
                        edits.append(summary)
                if len(previous) > len(current):
                    edits.append(f"Removed work records · {mark.label}")
            elif any(v != prior.get(k) for k, v in data.items() if k in prior or v):
                edits.append(f"Updated {mark.kind} · {mark.label}")
        for prev in old.values():
            edits.append(f"Removed {prev['kind']} · {prev['label']}")
    return " · ".join(edits) or "Saved project"


@router.get("/{pid}/team")
def list_team(pid: str, account: str = Depends(user)):
    with connect() as db:
        row = accessible(db, account, pid)
        owner = db.execute("SELECT username FROM owners WHERE id=?", (row["owner"],)).fetchone()[0]
        members = db.execute(
            """SELECT o.username,m.role FROM members m JOIN owners o ON o.id=m.member
               WHERE m.project=? ORDER BY o.username""",
            (pid,),
        )
        return {"owner": owner, "members": [dict(m) for m in members]}


@router.put("/{pid}/team/{username}")
def grant(pid: str, username: str, grant: Grant, account: str = Depends(user)):
    with connect(write=True) as db:
        row = accessible(db, account, pid, "owner")
        if not db.execute("SELECT username FROM owners WHERE id=?", (account,)).fetchone()[0]:
            raise HTTPException(403, "Create an account before sharing a project.")
        if row["status"] != "ready":
            raise HTTPException(409, "Wait until the build is ready.")
        target = db.execute("SELECT id,username FROM owners WHERE username=?", (username,)).fetchone()
        if not target:
            raise HTTPException(404, "No account with this username exists on this server.")
        if target["id"] == account:
            raise HTTPException(422, "You already own this project.")
        db.execute(
            """INSERT INTO members VALUES(?,?,?)
               ON CONFLICT(project,member) DO UPDATE SET role=excluded.role""",
            (pid, target["id"], grant.role),
        )
        activity(db, pid, account, "team", f"Granted {grant.role} access to {target['username']}")
    return {"username": target["username"], "role": grant.role}


@router.delete("/{pid}/team/{username}", status_code=204)
def revoke(pid: str, username: str, account: str = Depends(user)):
    with connect(write=True) as db:
        accessible(db, account, pid, "owner")
        changed = db.execute(
            """DELETE FROM members WHERE project=? AND member IN
               (SELECT id FROM owners WHERE username=?)""",
            (pid, username),
        ).rowcount
        if not changed:
            raise HTTPException(404, "Team member not found.")
        activity(db, pid, account, "team", f"Revoked access for {username}")


@router.get("/{pid}/activity")
def log(pid: str, account: str = Depends(user)):
    with connect() as db:
        accessible(db, account, pid)
        return [
            dict(r)
            for r in db.execute(
                """SELECT id, time, actor, action, summary FROM activity
              WHERE project=? ORDER BY id DESC LIMIT 500""",
                (pid,),
            )
        ]
