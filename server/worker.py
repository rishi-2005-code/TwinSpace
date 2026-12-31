"""Isolate each native reconstruction in a separate process."""

import json
import shutil
import signal
import sys
import traceback

from .store import connect, now, project_folder, update_job


def run(pid: str, attempt: int):
    with connect() as db:
        job = db.execute(
            "SELECT * FROM projects WHERE id=? AND attempt=? AND status='processing'", (pid, attempt)
        ).fetchone()
    if not job:
        return
    # COLMAP installs its own process-wide fatal signal handler at import.
    # The scheduler also uses SIGTERM for a *normal* user cancellation.
    import pycolmap  # noqa: F401

    signal.signal(signal.SIGTERM, signal.SIG_DFL)
    from .reconstruction.build import reconstruct
    from .reconstruction.depth import ModelUnavailable

    root = project_folder(pid)

    def report(progress, stage):
        update_job(pid, attempt, progress=progress, stage=stage)

    try:
        stats = reconstruct(root, json.loads(job["photos"]), report)
        update_job(
            pid,
            attempt,
            status="ready",
            progress=100,
            stage="Ready",
            updated=now(),
            result=json.dumps(stats, allow_nan=False),
        )
    except ModelUnavailable as exc:
        update_job(
            pid, attempt, status="failed", stage="Model unavailable", error=str(exc), updated=now()
        )
    except Exception:
        traceback.print_exc()
        update_job(
            pid,
            attempt,
            status="failed",
            stage="Build failed",
            error="The reconstruction could not finish. Retry or rebuild with a smaller set of clear, overlapping views.",
            updated=now(),
        )
    finally:
        shutil.rmtree(root / "work", ignore_errors=True)


if __name__ == "__main__":
    run(sys.argv[1], int(sys.argv[2]))
