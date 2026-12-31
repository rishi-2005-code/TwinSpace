"""A durable FIFO for one app instance. No GPU, Redis or external service required."""

import asyncio
import logging
import os
import shutil
import sys
from contextlib import suppress

from .config import MAX_JOB_SECONDS, ROOT, THREADS
from .store import connect, now, project_folder, update_job

log = logging.getLogger(__name__)


class Queue:
    def __init__(self):
        self.active = None
        self.changed = asyncio.Event()

    def recover(self):
        with connect(write=True) as db:
            db.execute("""UPDATE projects SET status='queued',stage='Resuming build',
                         progress=0,attempt=attempt+1 WHERE status='processing'""")

    @staticmethod
    def next():
        with connect(write=True) as db:
            job = db.execute(
                "SELECT id,attempt FROM projects WHERE status='queued' ORDER BY updated LIMIT 1"
            ).fetchone()
            if not job:
                return None
            db.execute(
                "UPDATE projects SET status='processing',stage='Preparing photos',progress=1 WHERE id=?",
                (job["id"],),
            )
            return tuple(job)

    @staticmethod
    def running(pid, attempt):
        with connect() as db:
            return bool(
                db.execute(
                    "SELECT 1 FROM projects WHERE id=? AND attempt=? AND status='processing'",
                    (pid, attempt),
                ).fetchone()
            )

    async def loop(self):
        self.recover()
        while True:
            self.changed.clear()
            job = self.next()
            if not job:
                with suppress(TimeoutError):
                    await asyncio.wait_for(self.changed.wait(), timeout=15)
                continue
            pid, attempt = job
            self.active = pid
            try:
                await self.build(pid, attempt)
            except Exception:
                log.exception("Could not launch reconstruction worker")
                update_job(
                    pid,
                    attempt,
                    status="failed",
                    stage="Build failed",
                    updated=now(),
                    error="The worker could not start. Check server resources and retry.",
                )
            finally:
                self.active = None
                with connect() as db:
                    row = db.execute("SELECT status FROM projects WHERE id=?", (pid,)).fetchone()
                root = project_folder(pid)
                if row is None:
                    shutil.rmtree(root, ignore_errors=True)
                elif row["status"] != "ready":
                    for directory in ("work", "output"):
                        shutil.rmtree(root / directory, ignore_errors=True)

    async def build(self, pid: str, attempt: int):
        root = project_folder(pid)
        for name in ("work", "output"):
            shutil.rmtree(root / name, ignore_errors=True)
            (root / name).mkdir()
        env = dict(
            os.environ, OMP_NUM_THREADS=str(THREADS), OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1"
        )
        process = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "server.worker", pid, str(attempt), cwd=ROOT, env=env
        )
        try:
            deadline = asyncio.get_running_loop().time() + MAX_JOB_SECONDS
            while process.returncode is None:
                if not self.running(pid, attempt):
                    # The worker records success just before it cleans its scratch space.
                    with suppress(TimeoutError):
                        await asyncio.wait_for(process.wait(), timeout=0.75)
                    return
                if asyncio.get_running_loop().time() >= deadline:
                    update_job(
                        pid,
                        attempt,
                        status="failed",
                        stage="Time limit reached",
                        updated=now(),
                        error="This build reached the server time limit. Try a smaller set of overlapping photos.",
                    )
                    return
                with suppress(TimeoutError):
                    await asyncio.wait_for(process.wait(), timeout=0.55)
            update_job(
                pid,
                attempt,
                status="failed",
                stage="Build interrupted",
                updated=now(),
                error="The worker exited before completion. Retry or use fewer photos.",
            )
        finally:
            if process.returncode is None:
                with suppress(ProcessLookupError):
                    process.terminate()
                try:
                    await asyncio.wait_for(process.wait(), timeout=5)
                except TimeoutError:
                    with suppress(ProcessLookupError):
                        process.kill()
                    await process.wait()
