"""The coordinators' word, each working day, on who is on duty.

On a Polish working day, once the digest hour has come, every coordinator and
admin is told who holds PRIMARY, SECONDARY and 11–19 today and on every day
off that follows, up to the next working day: a Friday's digest covers the
weekend, and the one before a holiday covers the holiday. A day off brings no
digest of its own, so nobody is written to on one. A role nobody holds is said
to be a gap rather than left out, and days no schedule in force reaches are
all gaps and still sent: those are the days a coordinator most needs the mail.

A duty whose holder has a leave entry on its day is one nobody took over. The
digest says so on that duty's line, and names who is on leave on the day it is
sent and the duties such people still hold in the seven days after it.
"""

import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import StrEnum
from typing import Protocol

from oncall.domain.calendar.models import leave_runs
from oncall.domain.ports import PublishedRoster
from oncall.domain.roster import Duty
from oncall.domain.vocabulary import AssignmentRole
from oncall.workdays import is_polish_working_day, next_working_day

#: How far past the day it is sent the digest reads the duties of people on leave.
LEAVE_HORIZON = timedelta(days=7)


class Gap(StrEnum):
    """Why a role has nobody on a day, in the words the mail says it in."""

    #: The role serves that day and no duty in force names anybody.
    unstaffed = "brak obsady"
    #: 11–19 on a day that is not a Polish working day: there is no shift,
    #: and the duties in force never name one.
    day_off = "brak dyżuru (dzień wolny)"


@dataclass(frozen=True)
class DayDuties:
    """Who is on duty on one day."""

    day: date
    #: In the order a day's roles are read in: PRIMARY, SECONDARY, 11–19. Each
    #: with the name of whoever holds it, or why nobody does.
    holders: tuple[tuple[AssignmentRole, str | Gap], ...]
    #: The roles whose holder has a leave entry on this day.
    held_on_leave: frozenset[AssignmentRole] = frozenset()


@dataclass(frozen=True)
class DutyDigest:
    """One working day's digest."""

    #: The working day it is sent on, then the days off that follow it.
    days: tuple[DayDuties, ...]
    #: Who is on leave on the day it is sent, by name, each with the last day
    #: of that leave.
    on_leave: tuple[tuple[str, date], ...] = ()
    #: The duties of the seven days after that day whose holder is on leave
    #: then: day, role and name, in the order they are read in.
    leave_duties: tuple[tuple[date, AssignmentRole, str], ...] = ()

    @property
    def sent_on(self) -> date:
        return self.days[0].day


class DigestRecipients(Protocol):
    async def send(self, digest: DutyDigest) -> int:
        """Queue the digest for every coordinator and admin who was not sent
        this day's before; answers how many were queued now."""
        ...


class DigestTeam(Protocol):
    async def leave_entries(
        self, starts_on: date, ends_on: date, holding: Iterable[uuid.UUID]
    ) -> list[tuple[uuid.UUID, str, date, date]]:
        """The leave entries that end on `starts_on` or later, also those past
        `ends_on`, of members active in the range and anyone holding a duty in
        it: member, name, first and last day, by name."""
        ...


@dataclass(frozen=True)
class DigestPorts:
    roster: PublishedRoster
    team: DigestTeam
    recipients: DigestRecipients


async def digest_for(working_day: date, ports: DigestPorts) -> DutyDigest:
    """The digest of a working day, read from the duties in force: that day
    and every day before the next working one, with the leaves that touch
    them and the seven days after that day."""
    following = next_working_day(working_day)
    last_day = max(following - timedelta(days=1), working_day + LEAVE_HORIZON)
    duties = await ports.roster.duties_in_force(working_day, last_day)
    entries = await ports.team.leave_entries(
        working_day,
        last_day,
        {duty.member_id for duty in duties.values() if duty.member_id is not None},
    )
    by_member: defaultdict[tuple[uuid.UUID, str], list[tuple[date, date]]] = defaultdict(list)
    for member_id, name, first, last in entries:
        by_member[member_id, name].append((first, last))
    leaves = [
        (member_id, name, first, last)
        for (member_id, name), ranges in by_member.items()
        for first, last in leave_runs(ranges)
    ]

    def on_leave(duty: Duty) -> bool:
        return any(
            first <= duty.service_date <= last and duty.held_by(member_id, name)
            for member_id, name, first, last in leaves
        )

    held_on_leave = {slot for slot, duty in duties.items() if on_leave(duty)}
    week_ahead = [working_day + timedelta(days=offset + 1) for offset in range(LEAVE_HORIZON.days)]
    days = []
    for offset in range((following - working_day).days):
        day = working_day + timedelta(days=offset)
        holders: list[tuple[AssignmentRole, str | Gap]] = []
        for role in AssignmentRole:
            duty = duties.get((day, role))
            if duty is not None:
                holders.append((role, duty.assignee_name))
            elif role is AssignmentRole.late_shift and not is_polish_working_day(day):
                holders.append((role, Gap.day_off))
            else:
                holders.append((role, Gap.unstaffed))
        days.append(
            DayDuties(
                day=day,
                holders=tuple(holders),
                held_on_leave=frozenset(
                    role for role in AssignmentRole if (day, role) in held_on_leave
                ),
            )
        )
    return DutyDigest(
        days=tuple(days),
        on_leave=tuple(
            (name, last) for _, name, first, last in leaves if first <= working_day <= last
        ),
        leave_duties=tuple(
            (day, role, duties[day, role].assignee_name)
            for day in week_ahead
            for role in AssignmentRole
            if (day, role) in held_on_leave
        ),
    )


async def send_daily_digest(now_local: datetime, digest_hour: int, ports: DigestPorts) -> int:
    """Queue today's digest once the digest hour of a working day has come;
    answers how many were queued now. A scan later the same day reaches
    whoever has not had it - the worker was down at the hour, or the account
    is new - and otherwise answers 0. A day off queues nothing, whatever the
    working day before it missed."""
    today = now_local.date()
    if now_local.hour < digest_hour or not is_polish_working_day(today):
        return 0
    return await ports.recipients.send(await digest_for(today, ports))
