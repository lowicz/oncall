"""HTTP contract and mapping for the availability feature."""

import uuid
from datetime import date, datetime
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from oncall.domain.availability.models import AvailabilityEntry, StaffingNote
from oncall.domain.team import Member
from oncall.domain.vocabulary import AvailabilityKind
from oncall.i18n import translate
from oncall.presentation.staffing import StaffingResponse


class _AvailabilityRange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    starts_on: date
    ends_on: date
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_dates(self) -> Self:
        if self.ends_on < self.starts_on:
            raise ValueError(translate("availability.range_reversed"))
        if (self.ends_on - self.starts_on).days > 366:
            raise ValueError(translate("availability.range_too_long"))
        return self


class AvailabilityCreate(_AvailabilityRange):
    kind: AvailabilityKind


class AvailabilityRangeReplace(_AvailabilityRange):
    #: None clears the range.
    kind: AvailabilityKind | None
    #: The client's name for this stroke, for its Undo.
    undo_id: uuid.UUID | None = None


class StaffingNoteResponse(StaffingResponse):
    #: Whether a schedule already covers the day.
    scheduled: bool
    #: The others away that day who are on leave.
    also_on_leave: list[str]


class AvailabilityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: AvailabilityKind
    starts_on: date
    ends_on: date
    note: str | None
    created_at: datetime
    warning: str | None = None
    created_by_name: str | None = None
    #: The days this entry leaves a role with no reserve: a notice for whoever
    #: saved it, never a refusal.
    staffing: list[StaffingNoteResponse] = Field(default_factory=list)


def availability_response(
    entry: AvailabilityEntry,
    member: Member,
    warning: str | None = None,
    staffing: tuple[StaffingNote, ...] = (),
) -> AvailabilityResponse:
    """Translate a domain entry into the established HTTP representation."""
    return AvailabilityResponse(
        id=entry.id,
        kind=entry.kind,
        starts_on=entry.starts_on,
        ends_on=entry.ends_on,
        note=entry.note,
        created_at=entry.created_at,
        warning=warning,
        created_by_name=entry.filed_for(member),
        staffing=[
            StaffingNoteResponse(
                service_date=note.staffing.service_date,
                roles=list(note.staffing.roles),
                available=note.staffing.available,
                needed=note.staffing.needed,
                scheduled=note.scheduled,
                also_on_leave=list(note.also_on_leave),
            )
            for note in staffing
        ],
    )
