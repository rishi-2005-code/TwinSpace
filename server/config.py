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


MAX_JOBS = integer("TWINSPACE_QUEUE_LIMIT", 16)
MAX_PROJECTS = integer("TWINSPACE_PROJECT_LIMIT", 30)
MAX_JOB_SECONDS = integer("TWINSPACE_JOB_TIMEOUT", 3600)
THREADS = min(integer("TWINSPACE_THREADS", 2), os.cpu_count() or 1)
