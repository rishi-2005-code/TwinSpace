"""Project-scoped handovers with a point-in-time equipment snapshot and one receipt."""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from pydantic import Field, StringConstraints, model_validator

from .schemas import Data, Id, Name

Minutes = Annotated[int, Field(strict=True, ge=0, le=1440)]
Units = Annotated[int, Field(strict=True, ge=0, le=100000000)]
Stamp = Annotated[int, Field(strict=True, ge=0, le=253402300799999)]


class Losses(Data):
    breakdown: Minutes
    setup: Minutes
    supply: Minutes
    quality: Minutes
    other: Minutes


class Production(Data):
    planned: Minutes
    losses: Losses
    cycle: float = Field(gt=0, le=86400, allow_inf_nan=False, strict=True)
    total: Units
    rejected: Units

    @model_validator(mode="after")
    def balanced(self):
        run = self.planned - sum(self.losses.model_dump().values())
        if not self.planned or run < 0:
            raise ValueError("Losses cannot exceed planned production time")
        if self.rejected > self.total:
            raise ValueError("Rejected units exceed output")
        if (not run and self.total) or self.cycle * self.total > 60 * run + 1e-8:
            raise ValueError("Ideal production time exceeds runtime")
        return self


class Handover(Data):
    id: Id
    revision: int = Field(ge=0, strict=True)
    start: Stamp
    end: Stamp
    utcOffset: int = Field(ge=-720, le=840, strict=True)
    line: Name
    fromTeam: Name
    toTeam: Name
    notes: Annotated[str, StringConstraints(min_length=1, max_length=1600, strip_whitespace=True)]
    production: Production | None = None

    @model_validator(mode="after")
    def elapsed(self):
        if not 60000 <= self.end - self.start <= 86400000:
            raise ValueError("A completed shift must be between one minute and 24 hours")
        if self.production and self.production.planned * 60000 > self.end - self.start:
            raise ValueError("Planned production time exceeds the shift")
        return self


class Receipt(Data):
    name: Name


def shift_day(now: int, offset: int) -> str:
    return (datetime.fromtimestamp(now / 1000, UTC) + timedelta(minutes=offset)).date().isoformat()
