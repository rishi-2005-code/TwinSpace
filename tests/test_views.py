import pytest
from pydantic import ValidationError

from server.schemas import Studio

camera = dict(position=[1, 2, 10], target=[0, 1, 0], up=[0, 1, 0], aspect=1.6, fov=30)
view = dict(
    id="loading",
    name="Loading dock",
    camera=camera,
    mode="wireframe",
    layers=dict(grid=True, pins=False, cameras=False, shadows=True),
    section=dict(axis="x", value=0.34, flipped=False),
)


def test_saved_view_shape_and_legacy_studio():
    assert Studio(marks=[]).views == []
    scene = Studio(marks=[], views=[view])
    assert scene.model_dump(mode="json")["views"] == [view]
    assert len(Studio(marks=[], views=[{**view, "id": str(i)} for i in range(24)]).views) == 24
    for bad in [
        [view, view],
        [{**view, "id": str(i)} for i in range(25)],
        [{**view, "name": " "}],
        [{**view, "mode": "html"}],
        [{**view, "layers": {**view["layers"], "grid": "false"}}],
        [{**view, "section": {**view["section"], "value": 2}}],
    ]:
        with pytest.raises(ValidationError):
            Studio(marks=[], views=bad)


@pytest.mark.parametrize(
    "update",
    [
        dict(position=camera["target"]),
        dict(position=[0, 11, 0]),
        dict(target=[1, 1, float("nan")]),
        dict(up=[0, 0, 0]),
        dict(aspect=0),
        dict(fov=180),
        dict(position=[10000, 0, 0]),
    ],
)
def test_reject_unusable_orbit(update):
    with pytest.raises(ValidationError):
        Studio(marks=[], views=[{**view, "camera": {**camera, **update}}])


def test_view_access_history_and_concurrent_revision(client):
    from test_studio import create

    from server import store

    def profile(username):
        client.cookies.clear()
        assert client.get("/api/workspace").is_success
        assert client.post(
            "/api/account/register", json={"username": username, "password": "test-facilities-920"}
        ).is_success
        return dict(client.cookies)

    engineer = profile("Engineer")
    profile("Supervisor")
    pid = create(client)
    with store.connect(write=True) as db:
        db.execute("UPDATE projects SET status='ready' WHERE id=?", (pid,))
    uri = "/api/projects/" + pid

    def save(revision, *views):
        return client.patch(uri, json={"revision": revision, "studio": {**store.EMPTY, "views": views}})

    def last():
        return client.get(uri + "/activity").json()[0]["summary"]

    other = {**view, "id": "office", "name": "Office"}
    assert save(0, view, other).is_success
    assert "Saved view · Office" in last()
    assert save(0).status_code == 409
    assert save(1, other, view).is_success
    assert "Reordered views" in last()
    assert save(2, {**other, "name": "Reception"}).is_success
    assert "Removed view · Loading dock" in last() and "Updated view · Reception" in last()
    assert client.put(uri + "/team/engineer", json={"role": "viewer"}).is_success
    client.cookies.clear()
    client.cookies.update(engineer)
    assert client.get(uri).json()["studio"]["views"][0]["name"] == "Reception"
    assert save(3).status_code == 403
