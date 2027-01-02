"""Same-origin web studio, API and single-process reconstruction scheduler."""

import asyncio
import sqlite3
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import accounts, collaboration, projects, readings, shifts, store
from .config import ALLOWED_HOSTS, MAX_BATCH, WEB
from .jobs import Queue


@asynccontextmanager
async def lifespan(app):
    with store.exclusive_installation():
        store.initialize()
        app.state.signin_attempts = {}
        jobs = Queue()
        app.state.jobs = jobs
        task = asyncio.create_task(jobs.loop())
        app.state.scheduler = task
        try:
            yield
        finally:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task


app = FastAPI(title="TwinSpace", version="2.0", lifespan=lifespan, docs_url=None, redoc_url=None)


if ALLOWED_HOSTS:
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS, www_redirect=False)


@app.middleware("http")
async def guard(request: Request, call_next):
    path = request.url.path
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        # No CORS grants. A cross-origin form cannot supply this header.
        if not path.startswith("/api/ingest/") and request.headers.get("x-twinspace") != "studio":
            return JSONResponse({"detail": "Missing studio header."}, 403)
        length = request.headers.get("content-length", "0")
        limit = 1024 * 1024
        if path == "/api/projects" and request.method == "POST":
            limit = MAX_BATCH + 256 * 1024
        elif request.method == "PATCH" and path.startswith("/api/projects/") and path.count("/") == 3:
            # A complete register can include 500 orders with 12 multilingual findings apiece.
            limit = 12 * 1024 * 1024
        if request.headers.get("transfer-encoding") or not length.isdecimal():
            return JSONResponse({"detail": "Use a request with a known content length."}, 411)
        if len(length) > 12 or int(length) > limit:
            return JSONResponse(
                {
                    "detail": f"Request too large. This endpoint accepts up to {limit // (1024 * 1024)} MiB."
                },
                413,
            )
    response = await call_next(request)
    if path.startswith("/api/"):
        response.headers["cache-control"] = "private, no-store"
    response.headers["x-content-type-options"] = "nosniff"
    response.headers["referrer-policy"] = "no-referrer"
    response.headers["permissions-policy"] = "microphone=(), geolocation=(), payment=(), usb=()"
    response.headers["cross-origin-resource-policy"] = "same-origin"
    response.headers["x-frame-options"] = "DENY"
    response.headers["content-security-policy"] = (
        "default-src 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; base-uri 'none'; img-src 'self' blob: data:; "
        "style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' blob:"
    )
    return response


@app.exception_handler(RequestValidationError)
async def invalid(_request, exc):
    # Avoid echoing private request bodies (notably passwords).
    return JSONResponse({"detail": "Some values are invalid. Check the form and try again."}, 422)


@app.get("/api/health")
def health():
    return {"status": "ok", "app": "TwinSpace"}


@app.get("/api/ready")
def ready(request: Request):
    """Report dependencies without leaking paths, queue data or project identifiers."""
    try:
        with store.connect() as db:
            db.execute("SELECT 1 FROM projects LIMIT 1").fetchone()
        if not request.app.state.scheduler.done() and store.storage_available():
            return {"status": "ready"}
    except (OSError, sqlite3.Error):
        pass
    return JSONResponse({"status": "unavailable"}, status_code=503)


app.include_router(accounts.router)
app.include_router(collaboration.router)
app.include_router(projects.router)
app.include_router(readings.router)
app.include_router(shifts.router)
if (WEB / "index.html").is_file():
    app.mount("/", StaticFiles(directory=WEB, html=True), name="studio")
