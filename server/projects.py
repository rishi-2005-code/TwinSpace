"""Project lifecycle. Every read, mutation and file fetch checks the current project role."""

import asyncio
import json
import secrets
import shutil
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import TypeAdapter, ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from . import config
from .accounts import user
from .collaboration import accessible, activity, describe_changes, protect_records
from .config import MAX_BATCH, MAX_FILE, MAX_JOBS, MAX_PHOTOS, MAX_PROJECTS
from .photos import PhotoError, normalize
from .schemas import Category, Change, Name
from .store import EMPTY, connect, now, project_folder, public_project, storage_available

router = APIRouter(prefix="/api/projects")
photo_slots = asyncio.Semaphore(2)


def owned(db, owner: str, pid: str):
    return accessible(db, owner, pid, "owner")


def capacity(db, owner: str, creating=True):
    if not storage_available():
        raise HTTPException(507, "The server is low on storage. Ask an administrator to free up space.")
    if not config.ALLOW_GUEST_BUILDS:
        account = db.execute("SELECT username FROM owners WHERE id=?", (owner,)).fetchone()
        if not account or not account["username"]:
            raise HTTPException(403, "Sign in to build or retry a twin on this installation.")
    queued = db.execute(
        "SELECT COUNT(*) FROM projects WHERE status IN ('processing','queued')"
    ).fetchone()[0]
    if queued >= MAX_JOBS:
        raise HTTPException(429, "The build queue is full. Please try again shortly.")
    if creating:
        count = db.execute("SELECT COUNT(*) FROM projects WHERE owner=?", (owner,)).fetchone()[0]
        if count >= MAX_PROJECTS:
            raise HTTPException(
                409, f"This workspace has reached {MAX_PROJECTS} projects. Delete an unused twin first."
            )


def retained(db, owner, source, raw, target: Path):
    photos = []
    if source:
        row = owned(db, owner, source)
        base = project_folder(source)
        old = json.loads(row["photos"])
        try:
            indices = json.loads(raw)
            if (
                not isinstance(indices, list)
                or len(indices) > MAX_PHOTOS
                or any(type(i) is not int or not 0 <= i < len(old) for i in indices)
                or len(set(indices)) != len(indices)
            ):
                raise ValueError
        except (ValueError, TypeError) as exc:
            raise HTTPException(400, "Choose valid source photos.") from exc
        for index in indices:
            for name in ("images", "thumbs"):
                shutil.copyfile(
                    base / name / f"{index:03d}.jpg", target / name / f"{len(photos):03d}.jpg"
                )
            photos.append({**old[index], "id": len(photos)})
    return photos


async def read_new(uploads: list[UploadFile], photos: list[dict], root: Path):
    size = 0
    if len(uploads) + len(photos) > MAX_PHOTOS:
        raise HTTPException(413, f"A build accepts up to {MAX_PHOTOS} photos.")
    fingerprints = {p["fingerprint"] for p in photos}
    for i, upload in enumerate(uploads):
        if not isinstance(upload, UploadFile):
            raise HTTPException(400, "Invalid file field.")
        data = await upload.read(MAX_FILE + 1)
        size += len(data)
        if size > MAX_BATCH:
            raise HTTPException(413, "The upload exceeds 512 MB.")
        try:
            info = await run_in_threadpool(normalize, data, root, len(photos))
        except PhotoError as exc:
            raise HTTPException(422, f"Photo {i + 1}. {exc}") from exc
        if info["fingerprint"] in fingerprints:
            raise HTTPException(
                422, f"Photo {i + 1} repeats another view. Remove duplicate photos before building."
            )
        fingerprints.add(info["fingerprint"])
        photos.append(info)
    if not photos:
        raise HTTPException(422, "Choose at least one photo.")


@router.post("", status_code=202)
async def create(request: Request, owner: str = Depends(user)):
    with connect() as db:
        capacity(db, owner)
    uid = secrets.token_hex(16)
    root = project_folder(uid)
    queued = False
    try:
        async with (
            photo_slots,
            request.form(max_files=MAX_PHOTOS, max_fields=8, max_part_size=4096) as form,
        ):
            try:
                name = TypeAdapter(Name).validate_python(form.get("name", ""))
                category = TypeAdapter(Category).validate_python(form.get("category", "Other"))
                source = TypeAdapter(str).validate_python(form.get("source", ""))
            except ValidationError as exc:
                raise HTTPException(
                    422, "Enter a name (1–80 characters) and a valid space type."
                ) from exc
            (root / "images").mkdir(parents=True)
            (root / "thumbs").mkdir()
            with connect() as db:
                photos = retained(db, owner, source, form.get("retain", "[]"), root)
            await read_new(form.getlist("photos"), photos, root)
        stamp = now()
        with connect(write=True) as db:
            capacity(db, owner)
            if not db.execute("SELECT 1 FROM owners WHERE id=?", (owner,)).fetchone():
                raise HTTPException(409, "Workspace changed. Please upload again.")
            db.execute(
                """INSERT INTO projects(id,owner,name,category,created,updated,status,stage,photos,studio)
                       VALUES (?,?,?,?,?,?,'queued','Waiting to build',?,?)""",
                (uid, owner, name, category, stamp, stamp, json.dumps(photos), json.dumps(EMPTY)),
            )
            activity(db, uid, owner, "created", f"Created project with {len(photos)} photos")
            item = public_project(owned(db, owner, uid))
        queued = True
        request.app.state.jobs.changed.set()
        return item
    except OSError as exc:
        raise HTTPException(507, "Unable to store photos. Check free space and try again.") from exc
    finally:
        if not queued:
            shutil.rmtree(root, ignore_errors=True)


@router.get("/{pid}")
def get_project(pid: str, owner: str = Depends(user)):
    with connect() as db:
        return public_project(accessible(db, owner, pid))


@router.patch("/{pid}")
def change_project(pid: str, change: Change, owner: str = Depends(user)):
    with connect(write=True) as db:
        row = accessible(db, owner, pid, "editor")
        if row["revision"] != change.revision:
            raise HTTPException(
                409, "This twin was updated elsewhere. Reload it before making more changes."
            )
        if change.studio and row["status"] != "ready":
            raise HTTPException(409, "Wait until the build is ready.")
        studio = row["studio"]
        if change.studio:
            try:
                change.studio.validate_sources(json.loads(row["photos"]))
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
            protect_records(row, change.studio)
            keep = {
                m.id: m.unit for m in change.studio.marks if m.kind == "pin" and m.state == "sensor"
            }
            old = {
                m["id"]: m.get("unit", "")
                for m in json.loads(studio)["marks"]
                if m.get("state") == "sensor"
            }
            for pin, unit in old.items():
                if keep.get(pin) == unit:
                    continue
                recorded = (
                    db.execute(
                        "SELECT 1 FROM readings WHERE project=? AND pin=? LIMIT 1", (pid, pin)
                    ).fetchone()
                    or db.execute(
                        "SELECT 1 FROM ingests WHERE project=? AND pin=?", (pid, pin)
                    ).fetchone()
                )
                if pin in keep:
                    if recorded:
                        raise HTTPException(
                            409,
                            "This sensor has readings or a write key. Use a new sensor for another unit.",
                        )
                    continue
                if row["role"] != "owner" and recorded:
                    raise HTTPException(
                        403, "Only the owner can remove a connected sensor or its readings."
                    )
                db.execute("DELETE FROM readings WHERE project=? AND pin=?", (pid, pin))
                db.execute("DELETE FROM ingests WHERE project=? AND pin=?", (pid, pin))
            studio = change.studio.model_dump_json()
        db.execute(
            """UPDATE projects SET name=?, category=?, updated=?, studio=?, revision=revision+1
                      WHERE id=?""",
            (change.name or row["name"], change.category or row["category"], now(), studio, pid),
        )
        activity(db, pid, owner, "edited", describe_changes(row, change))
        return public_project(accessible(db, owner, pid))


@router.delete("/{pid}", status_code=204)
async def delete_project(pid: str, request: Request, owner: str = Depends(user)):
    with connect(write=True) as db:
        owned(db, owner, pid)
        db.execute("DELETE FROM projects WHERE id=?", (pid,))
    if request.app.state.jobs.active != pid:
        await run_in_threadpool(shutil.rmtree, project_folder(pid), ignore_errors=True)


@router.post("/{pid}/cancel")
async def cancel(pid: str, request: Request, owner: str = Depends(user)):
    return control(pid, "cancel", request, owner)


@router.post("/{pid}/retry")
async def retry(pid: str, request: Request, owner: str = Depends(user)):
    return control(pid, "retry", request, owner)


def control(pid: str, action: str, request: Request, owner: str):
    with connect(write=True) as db:
        row = owned(db, owner, pid)
        if action == "cancel" and row["status"] in ("queued", "processing"):
            state, stage = "cancelled", "Build cancelled"
        elif action == "retry" and row["status"] in ("failed", "cancelled"):
            capacity(db, owner, creating=False)
            state, stage = "queued", "Waiting to rebuild"
        else:
            raise HTTPException(409, "This build has already changed state.")
        db.execute(
            """UPDATE projects SET status=?,stage=?,progress=0,error=NULL,
                      attempt=attempt+1,updated=? WHERE id=?""",
            (state, stage, now(), pid),
        )
        activity(db, pid, owner, action, "Build cancelled" if action == "cancel" else "Restarted build")
        item = public_project(owned(db, owner, pid))
    request.app.state.jobs.changed.set()
    return item


@router.get("/{pid}/files/{collection}/{name}")
def file(pid: str, collection: str, name: str, owner: str = Depends(user)):
    with connect() as db:
        row = accessible(db, owner, pid)
    if collection == "output" and row["status"] == "ready" and name in ("model.glb", "cloud.ply"):
        media = "model/gltf-binary" if name.endswith(".glb") else "application/octet-stream"
    elif collection in ("images", "thumbs") and name in {
        f"{item['id']:03d}.jpg" for item in json.loads(row["photos"])
    }:
        media = "image/jpeg"
    else:
        raise HTTPException(404)
    path = project_folder(pid) / collection / name
    if not path.is_file():
        raise HTTPException(404, "This file is missing. Rebuild the twin to regenerate it.")
    return FileResponse(path, media_type=media)
