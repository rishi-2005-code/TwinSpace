"""Launch an isolated API and the built studio for Playwright. No user data is touched."""

import os
import signal
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn


def main():
    root = Path(__file__).resolve().parents[1]
    if not (root / "web/dist/index.html").exists():
        raise SystemExit("Build the studio first with npm --prefix web run build")
    workspace = Path(os.environ.get("TWINSPACE_DATA", root / ".data"))
    os.environ.setdefault("TWINSPACE_MODELS", str(workspace / "models"))
    # Uvicorn re-raises SIGTERM after a graceful shutdown. Turn it into a
    # Python exit so the temporary folder is still removed.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    with TemporaryDirectory(prefix="twinspace-test-") as project:
        os.environ["TWINSPACE_DATA"] = project
        uvicorn.run("server.main:app", host="127.0.0.1", port=8766, log_level="warning")


if __name__ == "__main__":
    main()
