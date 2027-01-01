"""Process configuration shared by the HTTP server and its reconstruction worker."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.getenv("TWINSPACE_DATA", ROOT / ".data")).resolve()
MODEL_DIR = Path(os.getenv("TWINSPACE_MODELS", DATA / "models")).resolve()
WEB = ROOT / "web" / "dist"
MAX_PHOTOS = 80
MAX_FILE = 32 * 1024 * 1024
MAX_BATCH = 512 * 1024 * 1024
MAX_PIXELS = 65_000_000


def integer(name: str, default: int, minimum: int = 1, maximum: int = 2**31 - 1) -> int:
    raw = os.getenv(name, str(default)).strip()
    if not raw.isascii() or not raw.isdecimal() or len(raw) > 12 or not minimum <= int(raw) <= maximum:
        raise ValueError(f"{name} must be an integer from {minimum} to {maximum}")
    return int(raw)


def flag(name: str, default: bool) -> bool:
    raw = os.getenv(name, "1" if default else "0").strip().lower()
    if raw not in ("1", "0", "true", "false"):
        raise ValueError(f"{name} must be 1, 0, true or false")
    return raw in ("1", "true")


ALLOW_REGISTRATION = flag("TWINSPACE_ALLOW_REGISTRATION", True)
ALLOW_GUEST_BUILDS = flag("TWINSPACE_ALLOW_GUEST_BUILDS", True)
MAX_JOBS = integer("TWINSPACE_QUEUE_LIMIT", 16)
MAX_PROJECTS = integer("TWINSPACE_PROJECT_LIMIT", 30)
MAX_JOB_SECONDS = integer("TWINSPACE_JOB_TIMEOUT", 3600)
THREADS = min(integer("TWINSPACE_THREADS", 2), os.cpu_count() or 1)
SESSION_SECONDS = integer("TWINSPACE_SESSION_HOURS", 90 * 24, maximum=24 * 365) * 3600
SECURE_COOKIES = flag("TWINSPACE_SECURE_COOKIES", False)

ALLOWED_HOSTS = [
    s.strip().lower() for s in os.getenv("TWINSPACE_ALLOWED_HOSTS", "").split(",") if s.strip()
]
RESERVE_BYTES = integer("TWINSPACE_DISK_RESERVE_MB", 0, minimum=0) * 1024 * 1024
