"""Validated studio state, independent of the rendering engine."""

import base64
from datetime import date
from io import BytesIO
from math import dist
from typing import Annotated, Literal

from PIL import Image
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator

Category = Literal["Industrial", "Residential", "Commercial", "Public", "Interior", "Other"]
Name = Annotated[str, StringConstraints(min_length=1, max_length=80, strip_whitespace=True)]


def valid_id(value: str) -> str:
    if value in {
        "__proto__",
        "constructor",
        "toString",
        "valueOf",
        "propertyIsEnumerable",
        "isPrototypeOf",
        "toLocaleString",
        "hasOwnProperty",
        "__defineGetter__",
        "__defineSetter__",
        "__lookupGetter__",
        "__lookupSetter__",
    }:
        raise ValueError("Reserved identifier")
    return value


Id = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{1,64}$"), AfterValidator(valid_id)]
Coordinate = Annotated[float, Field(ge=-100, le=100, allow_inf_nan=False)]
Vec = tuple[Coordinate, Coordinate, Coordinate]
Number = Annotated[float, Field(allow_inf_nan=False, ge=-1e12, le=1e12)]


class Data(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Credentials(Data):
    username: Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,31}$")]
    password: str = Field(min_length=10, max_length=128)


Priority = Literal["low", "normal", "high", "critical"]
Short = Annotated[str, StringConstraints(max_length=80, strip_whitespace=True)]
DateString = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]


class InspectionItem(Data):
    id: Id
    label: Name
    state: Literal["pending", "passed", "failed", "na"] = "pending"
    note: str = Field(default="", max_length=240)


class WorkOrder(Data):
    id: Id
    title: Name
    due: DateString
    assignee: Short = ""
    priority: Priority = "normal"
    status: Literal["open", "active", "closed"] = "open"
    created: int = Field(ge=0, le=8640000000000000)
    finished: int | None = Field(default=None, ge=0, le=8640000000000000)
    result: Literal["passed", "repaired", "attention"] | None = None
    resolution: str = Field(default="", max_length=800)
    interval: int = Field(default=0, ge=0, le=3650)
    followUpOf: Id | None = None
    checks: list[InspectionItem] = Field(default_factory=list, max_length=12)

    @model_validator(mode="after")
    def lifecycle(self):
        date.fromisoformat(self.due)
        if len({check.id for check in self.checks}) != len(self.checks):
            raise ValueError("Repeated checklist item")
        if self.status == "closed":
            if any(check.state == "pending" for check in self.checks):
                raise ValueError("Complete every inspection item before closing")
            failed = [check for check in self.checks if check.state == "failed"]
            if failed and (
                self.result != "attention" or not all(check.note.strip() for check in failed)
            ):
                raise ValueError("Failed checks require individual notes and a follow-up outcome")
            if (
                self.finished is None
                or self.finished < self.created
                or self.result is None
                or not self.resolution.strip()
            ):
                raise ValueError("A closed order needs a completion date, outcome and note")
        elif self.finished is not None or self.result is not None or self.resolution:
            raise ValueError("Only closed orders have a resolution")
        return self


class Asset(Data):
    tag: Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,39}$")]
    system: Literal[
        "Mechanical", "Electrical", "HVAC", "Plumbing", "Structure", "Fire safety", "Controls", "Other"
    ]
    zone: Short = ""
    owner: Short = ""
    criticality: Priority = "normal"
    orders: list[WorkOrder] = Field(default_factory=list, max_length=250)

    @model_validator(mode="after")
    def follow_up_links(self):
        # A parent precedes its single direct successor. Later failures may form a chain.
        eligible = set()
        for order in self.orders:
            if order.followUpOf is not None:
                if order.followUpOf not in eligible:
                    raise ValueError(
                        "Corrective work requires a distinct earlier follow-up finding on this asset"
                    )
                eligible.remove(order.followUpOf)
            if order.result == "attention":
                eligible.add(order.id)
        return self


class Pin(Data):
    id: Id
    kind: Literal["pin"]
    a: Vec
    label: Name
    body: str = Field(default="", max_length=1500)
    state: Literal["info", "check", "done", "sensor"] = "info"
    unit: str = Field(default="", max_length=16)
    low: Number | None = None
    high: Number | None = None
    asset: Asset | None = None
    staleMinutes: int = Field(default=0, ge=0, le=525600)

    @model_validator(mode="after")
    def thresholds(self):
        if self.low is not None and self.high is not None and self.low >= self.high:
            raise ValueError("Low threshold must be less than high threshold")
        return self


class Distance(Data):
    id: Id
    kind: Literal["distance"]
    referenceMetres: float | None = Field(default=None, gt=0, le=1e9, allow_inf_nan=False)
    a: Vec
    b: Vec
    label: Name

    @model_validator(mode="after")
    def nonzero(self):
        if self.a == self.b:
            raise ValueError("Choose two different points")
        return self


class Area(Data):
    id: Id
    kind: Literal["area"]
    a: Vec
    points: list[Vec] = Field(min_length=2, max_length=63)
    label: Name

    @model_validator(mode="after")
    def polygon(self):
        vertices = [self.a, *self.points]
        if any(dist(a, b) < 1e-4 for i, a in enumerate(vertices) for b in vertices[i + 1 :]):
            raise ValueError("Area corners must be distinct")
        normal = [0.0, 0.0, 0.0]
        for a, b in zip(vertices, vertices[1:] + [vertices[0]], strict=True):
            for k in range(3):
                i, j = (k + 1) % 3, (k + 2) % 3
                normal[k] += a[i] * b[j] - b[i] * a[j]
        if sum(x * x for x in normal) < 4e-16:
            raise ValueError("Area must be positive")
        # Use the same dominant-plane segment test as the viewer. A crossed
        # polygon can have nonzero signed area and still give misleading data.
        axis = max(range(3), key=lambda i: abs(normal[i]))
        x, y = (axis + 1) % 3, (axis + 2) % 3

        def side(a, b, c):
            turn = (b[x] - a[x]) * (c[y] - a[y]) - (b[y] - a[y]) * (c[x] - a[x])
            return 0 if abs(turn) < 1e-10 else (1 if turn > 0 else -1)

        def on_segment(a, b, c):
            return all(min(a[i], b[i]) - 1e-9 <= c[i] <= max(a[i], b[i]) + 1e-9 for i in (x, y))

        n = len(vertices)
        for i, a in enumerate(vertices):
            b = vertices[(i + 1) % n]
            for k in range(i + 2, n):
                if i == 0 and k == n - 1:
                    continue
                c, d = vertices[k], vertices[(k + 1) % n]
                u, v, w, t = side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)
                if (
                    (u * v < 0 and w * t < 0)
                    or (not u and on_segment(a, b, c))
                    or (not v and on_segment(a, b, d))
                    or (not w and on_segment(c, d, a))
                    or (not t and on_segment(c, d, b))
                ):
                    raise ValueError("Area boundary crosses itself")
        return self


CameraUnit = Annotated[float, Field(ge=-1000, le=1000, allow_inf_nan=False)]
ViewPoint = tuple[CameraUnit, CameraUnit, CameraUnit]


class Orbit(Data):
    position: ViewPoint
    target: ViewPoint
    up: Vec
    fov: float = Field(ge=1, le=179, allow_inf_nan=False)
    aspect: float = Field(ge=0.01, le=100, allow_inf_nan=False)

    @model_validator(mode="after")
    def stable(self):
        radius = dist(self.position, self.target)
        up_length = dist(self.up, (0, 0, 0))
        if not 0.17 <= radius <= 500 or not 0.99 <= up_length <= 1.01:
            raise ValueError("Invalid camera distance or up vector")
        axis = sum((a - b) * v for a, b, v in zip(self.position, self.target, self.up, strict=True))
        if abs(axis) >= 0.9999999999999 * radius * up_length:
            raise ValueError("Camera direction and up are parallel")
        return self


class Cut(Data):
    axis: Literal["x", "y", "z"]
    value: float = Field(ge=0, le=1, allow_inf_nan=False)
    flipped: bool = Field(strict=True)


class Visibility(Data):
    pins: bool = Field(strict=True)
    shadows: bool = Field(strict=True)
    cameras: bool = Field(strict=True)
    grid: bool = Field(strict=True)


class SavedView(Data):
    id: Id
    name: Name
    camera: Orbit
    mode: Literal["model", "points", "wireframe"]
    layers: Visibility
    section: Cut | None


RoomSpan = Annotated[float, Field(strict=True, ge=5, le=14, allow_inf_nan=False)]


class Room(Data):
    id: Id
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
    use: Literal[
        "Office",
        "Workshop",
        "Storage",
        "Control room",
        "Lounge",
        "Kitchen",
        "Bedroom",
        "Gallery",
        "Classroom",
        "Computer lab",
        "Library",
        "Auditorium",
        "Student room",
        "Energy lab",
        "EV lab",
        "Empty",
    ]
    width: RoomSpan
    depth: RoomSpan
    source: int | None = Field(default=None, strict=True, ge=0, le=79)
    jpeg: str | None = Field(default=None, max_length=600000, min_length=4)
    panorama: bool = Field(default=False, strict=True)

    @model_validator(mode="after")
    def reference(self):
        if self.source is not None and self.jpeg is not None:
            raise ValueError("Choose one room reference")
        if self.panorama and self.source is None and self.jpeg is None:
            raise ValueError("A panorama requires a room photo")
        if self.jpeg is not None:
            try:
                raw = base64.b64decode(self.jpeg, validate=True)
                if not raw.startswith(b"\xff\xd8\xff") or not raw.endswith(b"\xff\xd9"):
                    raise ValueError
                with Image.open(BytesIO(raw), formats=("JPEG",)) as frame:
                    if max(frame.size) > 2048 or min(frame.size) < 64 or frame.getexif():
                        raise ValueError
                    if self.panorama and not (1.93 <= frame.width / frame.height <= 2.07):
                        raise ValueError
                    frame.verify()
            except (OSError, ValueError, Image.DecompressionBombError, SyntaxError, TypeError) as exc:
                raise ValueError("Invalid JPEG room reference") from exc
        return self


class Studio(Data):
    rooms: list[Room] = Field(default_factory=list, max_length=24)

    def validate_sources(self, photos: list[dict]):
        for room in self.rooms:
            i = room.source
            if i is None:
                continue
            if i >= len(photos) or (
                room.panorama and not 1.93 <= photos[i]["width"] / max(1, photos[i]["height"]) <= 2.07
            ):
                raise ValueError("Choose a valid project photo. Panoramas require a 2:1 image.")

    views: list[SavedView] = Field(default_factory=list, max_length=24)
    marks: list[Annotated[Pin | Distance | Area, Field(discriminator="kind")]] = Field(max_length=250)
    scale: float | None = Field(default=None, gt=0, le=1e7, allow_inf_nan=False)
    unit: Literal["m", "ft"] = "m"

    @model_validator(mode="after")
    def unique(self):
        if len({r.id for r in self.rooms}) != len(self.rooms):
            raise ValueError("Repeated room identifier")
        if sum(len(r.jpeg or "") for r in self.rooms) > 3600000:
            raise ValueError("Room images exceed the combined limit")
        if len({v.id for v in self.views}) != len(self.views):
            raise ValueError("Repeated view identifier")
        if len({mark.id for mark in self.marks}) != len(self.marks):
            raise ValueError("Repeated mark identifier")
        assets = [m.asset for m in self.marks if isinstance(m, Pin) and m.asset]
        if len({a.tag.upper() for a in assets}) != len(assets):
            raise ValueError("Asset tags must be unique")
        orders = [order.id for asset in assets for order in asset.orders]
        if len(orders) > 500 or len(orders) != len(set(orders)):
            raise ValueError("Too many work orders or repeated order identifier")
        return self


class Grant(Data):
    role: Literal["editor", "viewer"]


class Change(Data):
    revision: int = Field(ge=0)
    name: Name | None = None
    category: Category | None = None
    studio: Studio | None = None


class Reading(Data):
    value: Number


class DeviceReading(Reading):
    eventId: Id | None = None
    observedAt: int | None = Field(default=None, strict=True, ge=0, le=8640000000000000)


class ImportedObservation(Data):
    time: int = Field(strict=True, ge=1, le=8640000000000000)
    value: float = Field(strict=True, ge=-1e12, le=1e12, allow_inf_nan=False)


class ImportedSeries(Data):
    pin: Id
    unit: str = Field(max_length=16)
    previous: int | None = Field(strict=True, ge=0, le=8640000000000000)
    samples: list[ImportedObservation] = Field(min_length=1, max_length=1000)


class ReadingBatch(Data):
    revision: int = Field(strict=True, ge=0)
    retire: int = Field(strict=True, ge=0, le=1000)
    series: list[ImportedSeries] = Field(min_length=1, max_length=250)

    @model_validator(mode="after")
    def validate_series(self):
        if len({s.pin for s in self.series}) != len(self.series):
            raise ValueError("Repeated sensor identifier")
        if sum(len(s.samples) for s in self.series) > 1000:
            raise ValueError("An import accepts at most 1,000 observations")
        for s in self.series:
            last = s.previous or 0
            for item in s.samples:
                if item.time <= last:
                    raise ValueError("Observation times must be strictly increasing")
                last = item.time
        return self
