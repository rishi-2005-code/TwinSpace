import asyncio

import pytest
from fastapi.testclient import TestClient

from server import store
from server.jobs import Queue
from server.main import app


@pytest.fixture
def isolated(tmp_path, monkeypatch):
    root = tmp_path / "studio"
    monkeypatch.setattr(store, "DATA", root)
    monkeypatch.setattr(store, "DATABASE", root / "studio.db")
    monkeypatch.setattr(store, "PROJECTS", root / "projects")
    monkeypatch.setenv("TWINSPACE_DATA", str(root))
    return root


@pytest.fixture
def client(isolated, monkeypatch):
    # Queue state changes are deterministic in unit tests. Integration tests
    # use the actual scheduler and a subprocess.
    async def no_worker(self):
        await asyncio.Event().wait()

    monkeypatch.setattr(Queue, "loop", no_worker)
    with TestClient(app, headers={"X-TwinSpace": "studio"}) as studio:
        assert studio.get("/api/workspace").status_code == 200
        yield studio
