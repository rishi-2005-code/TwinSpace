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
MAX_JOBS = int(os.getenv("TWINSPACE_QUEUE_LIMIT", 16))
MAX_PROJECTS = int(os.getenv("TWINSPACE_PROJECT_LIMIT", 30))
MAX_JOB_SECONDS = int(os.getenv("TWINSPACE_JOB_TIMEOUT", 3600))
THREADS = max(1, min(int(os.getenv("TWINSPACE_THREADS", 2)), os.cpu_count() or 1))
