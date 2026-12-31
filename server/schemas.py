"""Validated studio state, independent of the rendering engine."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Category = Literal["Industrial", "Residential", "Commercial", "Public", "Interior", "Other"]
Name = Annotated[str, StringConstraints(min_length=1, max_length=80, strip_whitespace=True)]
Id = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{1,64}$")]
Coordinate = Annotated[float, Field(ge=-100, le=100, allow_inf_nan=False)]
Vec = tuple[Coordinate, Coordinate, Coordinate]
Number = Annotated[float, Field(allow_inf_nan=False, ge=-1e12, le=1e12)]


class Data(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Credentials(Data):
    username: Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,31}$")]
    password: str = Field(min_length=10, max_length=128)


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

    @model_validator(mode="after")
    def thresholds(self):
        if self.low is not None and self.high is not None and self.low >= self.high:
            raise ValueError("Low threshold must be less than high threshold")
        return self


class Distance(Data):
    id: Id
    kind: Literal["distance"]
    a: Vec
    b: Vec
    label: Name

    @model_validator(mode="after")
    def nonzero(self):
        if self.a == self.b:
            raise ValueError("Choose two different points")
        return self


class Studio(Data):
    marks: list[Annotated[Pin | Distance, Field(discriminator="kind")]] = Field(max_length=250)
    scale: float | None = Field(default=None, gt=0, le=1e7, allow_inf_nan=False)
    unit: Literal["m", "ft"] = "m"

    @model_validator(mode="after")
    def unique(self):
        if len({mark.id for mark in self.marks}) != len(self.marks):
            raise ValueError("Repeated mark identifier")
        return self


class Change(Data):
    revision: int = Field(ge=0)
    name: Name | None = None
    category: Category | None = None
    studio: Studio | None = None


class Reading(Data):
    value: Number
