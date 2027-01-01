"""Check the service record contract, including pre-checklist databases."""

import json

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from server.collaboration import protect_records
from server.schemas import Studio, WorkOrder

closed = dict(
    id="inspection",
    title="Site visit",
    due="2027-01-03",
    created=10,
    status="closed",
    result="attention",
    resolution="Investigate leak",
    finished=20,
)
failed = dict(id="e1", label="Visible damage", state="failed", note="Panel dent")


def pin(orders):
    return dict(
        id="p",
        label="Fan",
        kind="pin",
        a=[1, 1, 1],
        asset=dict(tag="H-1", system="HVAC", orders=orders),
    )


def test_inspection_closing_rules():
    assert WorkOrder(**closed, checks=[failed]).checks[0].note == "Panel dent"
    assert WorkOrder(**closed, checks=[{**failed, "state": "na", "note": ""}])
    assert WorkOrder(
        id="draft", title="Visit", due="2027-01-03", created=11, checks=[{**failed, "note": ""}]
    )
    for checks in [
        [{**failed, "state": "pending"}],
        [{**failed, "note": " "}],
        [failed, failed],
        [{**failed, "state": "unchecked"}],
        [{**failed, "note": "x" * 241}],
        [{**failed, "id": str(i)} for i in range(13)],
    ]:
        with pytest.raises(ValidationError):
            WorkOrder(**closed, checks=checks)
    with pytest.raises(ValidationError):
        WorkOrder(**{**closed, "result": "passed"}, checks=[failed])


def test_legacy_service_history_survives_and_stays_locked():
    row = {"role": "editor", "studio": json.dumps({"marks": [pin([closed])]})}
    protect_records(row, Studio(marks=[pin([closed])]))
    with pytest.raises(HTTPException) as error:
        protect_records(row, Studio(marks=[pin([{**closed, "checks": [failed]}])]))
    assert error.value.status_code == 409


def test_corrective_links_are_unambiguous_and_cannot_be_reassigned():
    from server.schemas import Asset

    task = dict(id="work", title="Repair", due="2027-01-04", created=30, followUpOf="inspection")
    second = {**closed, "id": "second"}

    def asset(orders):
        return Asset(tag="F-01", system="HVAC", orders=orders)

    assert asset([closed, task]).orders[-1].followUpOf == "inspection"
    for orders in (
        [task],
        [task, closed],
        [closed, task, {**task, "id": "dup"}],
        [{**closed, "result": "passed"}, task],
    ):
        with pytest.raises(ValidationError):
            asset(orders)
    row = {"role": "owner", "studio": json.dumps({"marks": [pin([closed, second, task])]})}
    for relink in ("second", None):
        with pytest.raises(HTTPException) as exc:
            protect_records(row, Studio(marks=[pin([closed, second, {**task, "followUpOf": relink}])]))
        assert exc.value.status_code == 409
