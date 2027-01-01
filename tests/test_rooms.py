import base64
import io

import pytest
from PIL import Image
from pydantic import ValidationError
from test_studio import create

from server import store
from server.schemas import Studio


def photo(size=(600, 300), exif=False):
    file = io.BytesIO()
    tags = Image.Exif()
    if exif:
        tags[315] = "Private"
    Image.new("RGB", size, "yellow").save(file, format="JPEG", exif=tags.tobytes() if exif else b"")
    return base64.b64encode(file.getvalue()).decode()


office = {"id": "bay-1", "name": "North bay", "use": "Office", "width": 5, "depth": 9}


@pytest.mark.parametrize(
    "props",
    [
        {"id": "__proto__"},
        {"width": 4.9},
        {"depth": float("nan")},
        {"panorama": 1},
        {"source": 80},
        {"source": 1, "jpeg": photo()},
        {"jpeg": "https://test.com"},
        {"jpeg": photo(exif=True)},
        {"jpeg": photo((2052, 100))},
        {"panorama": True},
        {"panorama": True, "jpeg": photo((128, 128))},
    ],
)
def test_room_references_and_limits(props):
    with pytest.raises(ValidationError):
        Studio(marks=[], rooms=[{**office, **props}])


def test_room_save_validates_photo_ownership_and_records_summary(client):
    pid = create(client)
    uri = "/api/projects/" + pid
    with store.connect(write=True) as db:
        db.execute("UPDATE projects SET status='ready' WHERE id=?", (pid,))

    def save(rooms, revision=0):
        return client.patch(uri, json={"revision": revision, "studio": {**store.EMPTY, "rooms": rooms}})

    for bad in [
        [office, office],
        [{**office, "source": 3}],
        [{**office, "source": 0, "panorama": True}],
        [{**office, "id": str(i)} for i in range(25)],
    ]:
        assert save(bad).status_code == 422
    rooms = [{**office, "source": 0}, {**office, "id": "second", "jpeg": photo(), "panorama": True}]
    assert save(rooms).status_code == 200
    assert save([office]).status_code == 409
    data = client.get(uri).json()["studio"]["rooms"]
    assert data[0]["source"] == 0 and data[1]["jpeg"] == rooms[1]["jpeg"]
    record = client.get(uri + "/activity").json()[0]["summary"]
    assert "2 rooms" in record and "North bay" not in record
