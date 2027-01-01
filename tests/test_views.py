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
