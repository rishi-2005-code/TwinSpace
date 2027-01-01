"""Session isolation for guests and optional password-protected local accounts."""

import asyncio
import secrets
import sqlite3
import time
from collections import deque

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool

from . import config
from .config import MAX_PROJECTS
from .schemas import Credentials
from .store import COOKIE, connect, digest, identity, now, public_project, start_session

router = APIRouter(prefix="/api")
hasher = PasswordHasher()
slots = asyncio.Semaphore(2)


def limit(request: Request):
    key = request.client.host if request.client else "local"
    attempts = request.app.state.signin_attempts
    queue = attempts.setdefault(key, deque())
    stamp = time.monotonic()
    while queue and queue[0] < stamp - 60:
        queue.popleft()
    if len(queue) >= 12:
        raise HTTPException(429, "Too many sign-in attempts. Try again in a minute.")
    queue.append(stamp)
    if len(attempts) > 2000:
        for k in list(attempts):
            if attempts[k][-1] < stamp - 60:
                del attempts[k]


def login_cookie(request: Request, response: Response, db, owner_id: str):
    token = start_session(db, owner_id, request.cookies.get(COOKIE))
    response.set_cookie(
        COOKIE,
        token,
        httponly=True,
        secure=config.SECURE_COOKIES or request.url.scheme == "https",
        samesite="lax",
        max_age=config.SESSION_SECONDS,
    )


def user(request: Request):
    with connect() as db:
        row = identity(db, request.cookies.get(COOKIE))
        if not row:
            raise HTTPException(401, "Session expired. Reload the workspace to sign in.")
        return row["id"]


@router.get("/workspace")
def workspace(request: Request, response: Response):
    with connect(write=True) as db:
        row = identity(db, request.cookies.get(COOKIE))
        if not row:
            owner = secrets.token_hex(16)
            db.execute("INSERT INTO owners(id,created) VALUES (?,?)", (owner, now()))
            login_cookie(request, response, db, owner)
            row = {"id": owner, "username": None}
        rows = db.execute(
            """SELECT p.*,CASE WHEN p.owner=? THEN 'owner' ELSE m.role END AS role
               FROM projects p LEFT JOIN members m ON p.id=m.project AND m.member=?
               WHERE p.owner=? OR m.member IS NOT NULL ORDER BY p.updated DESC""",
            (row["id"],) * 3,
        )
        return {
            "username": row["username"],
            "projects": [public_project(p) for p in rows],
            "policy": {
                "registration": config.ALLOW_REGISTRATION,
                "guestBuilds": config.ALLOW_GUEST_BUILDS,
            },
        }


@router.post("/account/{action}")
async def account(action: str, credentials: Credentials, request: Request, response: Response):
    limit(request)
    if action == "register" and not config.ALLOW_REGISTRATION:
        raise HTTPException(403, "Registration is closed. Ask your site administrator for an account.")
    with connect() as db:
        current = identity(db, request.cookies.get(COOKIE))
        target = db.execute("SELECT * FROM owners WHERE username=?", (credentials.username,)).fetchone()
    if not current or current["username"]:
        raise HTTPException(409, "Reload the workspace before signing in.")
    if action not in ("login", "register"):
        raise HTTPException(404)
    async with slots:
        if action == "register":
            hashed = await run_in_threadpool(hasher.hash, credentials.password)
        else:
            if target is None:
                await run_in_threadpool(hasher.hash, credentials.password)
                raise HTTPException(401, "Incorrect username or password.")
            try:
                await run_in_threadpool(hasher.verify, target["password"], credentials.password)
            except VerificationError as exc:
                raise HTTPException(401, "Incorrect username or password.") from exc
    with connect(write=True) as db:
        refreshed = identity(db, request.cookies.get(COOKIE))
        if not refreshed or refreshed["username"]:
            raise HTTPException(409, "The session has changed. Reload the workspace.")
        owner = current["id"]
        if action == "register":
            try:
                db.execute(
                    "UPDATE owners SET username=?,password=? WHERE id=?",
                    (credentials.username, hashed, owner),
                )
            except sqlite3.IntegrityError as exc:
                raise HTTPException(409, "That username is taken.") from exc
        else:
            # An administrator may have changed the password while Argon2 was checking it.
            valid = db.execute(
                "SELECT 1 FROM owners WHERE id=? AND password=?", (target["id"], target["password"])
            ).fetchone()
            if not valid:
                raise HTTPException(409, "The account changed. Please sign in again.")
            count = db.execute(
                "SELECT COUNT(*) FROM projects WHERE owner IN (?,?)", (owner, target["id"])
            ).fetchone()[0]
            if count > MAX_PROJECTS:
                raise HTTPException(
                    409, "Too many projects to combine these workspaces. Remove unused projects first."
                )
            db.execute("UPDATE projects SET owner=? WHERE owner=?", (target["id"], owner))
            db.execute("DELETE FROM owners WHERE id=?", (owner,))
            owner = target["id"]
        login_cookie(request, response, db, owner)
    return {"ok": True}


@router.post("/logout")
def logout(request: Request, response: Response):
    with connect(write=True) as db:
        row = identity(db, request.cookies.get(COOKIE))
        if not row or not row["username"]:
            raise HTTPException(400, "No signed-in account.")
        db.execute("DELETE FROM sessions WHERE token=?", (digest(request.cookies[COOKIE]),))
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.delete("/sessions/others")
def revoke_other_sessions(request: Request):
    """Keep this browser signed in and revoke its other active session tokens."""
    with connect(write=True) as db:
        token = request.cookies.get(COOKIE)
        row = identity(db, token)
        if not row or not row["username"]:
            raise HTTPException(403, "Sign in to manage your sessions.")
        removed = db.execute(
            "DELETE FROM sessions WHERE owner=? AND token<>? AND expires>?",
            (row["id"], digest(token), now()),
        ).rowcount
        return {"removed": removed}
