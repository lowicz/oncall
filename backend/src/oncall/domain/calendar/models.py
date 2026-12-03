import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from oncall.domain.clock import business_date
from oncall.domain.roster import Duty
from oncall.domain.staffing import Staffing
from oncall.domain.team import Actor, RolePeriod
from oncall.domain.vocabulary import (
    AvailabilityKind,
    CalendarEventColor,
    ScheduleStatus,
    UserRole,
)
from oncall.i18n import translate

#: The weekday abbreviations in the recorded language, Monday first; the
#: e-mails use them. A calendar day served over HTTP asks `weekday_name`.
WEEKDAYS = tuple(translate(f"weekday.{index}", "pl") for index in range(7))


def weekday_name(day: date) -> str:
    """The day's weekday abbreviation in the language of the request."""
    return translate(f"weekday.{day.weekday()}")


#: The longest range one calendar or events request may read.
MAX_RANGE_DAYS = 90
#: How far ahead the dashboard reads the published schedule.
DASHBOARD_HORIZON_DAYS = 90


@dataclass(frozen=True)
class Audience:
    """Whoever reads the calendar: a signed-in account, or a share link
    limited to its own date range."""

    role: UserRole
    account_id: uuid.UUID | None = None
    share_range: tuple[date, date] | None = None

    @property
    def coordinates(self) -> bool:
        return self.role in (UserRole.coordinator, UserRole.admin)

    @property
    def inside_team(self) -> bool:
        """A signed-in member, coordinator or admin. E-mail addresses and
        everyone's availability stay inside the team; a viewer or a share
        link still gets the on-call phone numbers, because calling whoever is
        on duty is what they open the dashboard for."""
        return (
            self.share_range is None
            and self.account_id is not None
            and (self.role != UserRole.viewer)
        )


@dataclass(frozen=True)
class CalendarEvent:
    id: uuid.UUID
    starts_on: date
    ends_on: date
    title: str
    color: CalendarEventColor
    created_at: datetime


@dataclass(frozen=True)
class NewCalendarEvent:
    actor: Actor
    starts_on: date
    ends_on: date
    title: str
    color: CalendarEventColor


@dataclass(frozen=True)
class CalendarEventChange:
    actor: Actor
    event_id: uuid.UUID
    #: Only the fields sent with a value; an explicit null leaves a field as is.
    #: JSON as the client sent it, which is why the values are `Any`.
    changes: dict[str, Any]


@dataclass(frozen=True)
class AvailabilityNote:
    kind: AvailabilityKind
    starts_on: date
    ends_on: date
    note: str | None
    created_at: datetime
    #: Display name of the account that wrote the entry, while it exists.
    created_by_name: str | None

    @property
    def backfilled_on(self) -> date | None:
        """The day a leave was written, when it began before that day: it was
        recorded after the fact. Read from the entry itself, which is kept
        for ever, not from the audit trail."""
        written_on = business_date(self.created_at)
        if self.kind == AvailabilityKind.leave and written_on > self.starts_on:
            return written_on
        return None


def leave_runs(entries: Iterable[tuple[date, date]]) -> list[tuple[date, date]]:
    """One member's leave entries, those on consecutive days joined into one."""
    runs: list[tuple[date, date]] = []
    for first, last in sorted(entries):
        if runs and runs[-1][1] + timedelta(days=1) == first:
            runs[-1] = (runs[-1][0], last)
        else:
            runs.append((first, last))
    return runs


@dataclass(frozen=True)
class CalendarMember:
    id: uuid.UUID
    display_name: str
    user_id: uuid.UUID | None
    active_from: date
    active_until: date | None
    eligibility: tuple[RolePeriod, ...]
    availability: tuple[AvailabilityNote, ...]

    def leave_runs(self) -> list[tuple[date, date]]:
        return leave_runs(
            (entry.starts_on, entry.ends_on)
            for entry in self.availability
            if entry.kind == AvailabilityKind.leave
        )


@dataclass(frozen=True)
class CalendarDay:
    service_date: date
    weekday: str
    is_day_off: bool
    holiday_name: str | None
    published: bool
    events: list[CalendarEvent]


@dataclass(frozen=True)
class CalendarDuty:
    duty: Duty
    #: "swap" for an approved swap, "manual_override" for any other override.
    change_kind: str | None


@dataclass(frozen=True)
class MemberAvailability:
    member_id: uuid.UUID
    #: The entry cut to the range that was read.
    entry: AvailabilityNote
    #: The whole entry, which may begin before the range or end after it.
    entry_starts_on: date
    entry_ends_on: date
    #: The day a leave was written, when that is after its first day: it was
    #: recorded after the fact, which the team is told, with who wrote it.
    backfilled_on: date | None
    backfilled_by: str | None


@dataclass(frozen=True)
class MemberLeave:
    """One leave that touches the range read, as a whole: the member's leave
    entries that follow one another day by day, wherever they begin and end."""

    member_id: uuid.UUID
    display_name: str
    starts_on: date
    ends_on: date
    #: The Polish working days of the whole leave.
    working_days: int
    #: The duties the member still holds on days of the leave, from the start
    #: of the range read to the end of the leave, earliest first.
    duties: list[Duty]


@dataclass(frozen=True)
class CalendarMatrix:
    starts_on: date
    ends_on: date
    days: list[CalendarDay]
    members: list[CalendarMember]
    #: Whether the team holds any member at all, independent of this range, so a
    #: window with no active member reads apart from a team with nobody in it.
    team_has_members: bool
    #: Eligibility is shown to coordinators only.
    shows_eligibility: bool
    duties: list[CalendarDuty]
    availability: list[MemberAvailability]
    leaves: list[MemberLeave]
    #: The days from today on that entries leave with no reserve for a role;
    #: for coordinators only, like eligibility.
    staffing: list[Staffing]


@dataclass(frozen=True)
class Contact:
    member_id: uuid.UUID
    display_name: str
    email: str | None
    phone: str | None


@dataclass(frozen=True)
class CurrentDuty:
    duty: Duty
    member_id: uuid.UUID | None
    contact_email: str | None
    contact_phone: str | None
    coverage_starts_at: str
    coverage_ends_at: str
    is_day_off: bool
    next_assignee_name: str | None
    next_service_date: date | None
    #: The holder has a leave entry on this day and nobody took the duty
    #: over. Known to the team only, like every availability entry.
    on_leave: bool = False


@dataclass(frozen=True)
class Dashboard:
    duties: list[Duty]
    current: list[CurrentDuty]
    today_is_day_off: bool
    today_holiday_name: str | None
    #: Where the most recent publication ends, even in the past, so a screen
    #: can say the published schedule has run out.
    last_published_ends_on: date | None = None

    @property
    def is_published(self) -> bool:
        """True when a visible day comes from a real publication, not only
        from imported history."""
        return any(duty.schedule_status == ScheduleStatus.published for duty in self.duties)
