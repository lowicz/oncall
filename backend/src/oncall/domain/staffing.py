"""Who is left to take each role on a day, once entries that block duty are counted.

The count a coordinator can check by hand: the people qualified for a role
who have neither "unavailable" nor leave that day, against the people the day
needs. It reads the entries only, never the schedule, so it says the same
about a day already published and a day the generator has yet to fill.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta

from oncall.domain.team import Member
from oncall.domain.vocabulary import ONCALL_ROLES, AssignmentRole
from oncall.workdays import is_working_day, polish_holidays


@dataclass(frozen=True)
class Staffing:
    """The people who can still take these roles on a day, and how many the
    day needs: as many is no reserve, fewer cannot be staffed."""

    service_date: date
    roles: tuple[AssignmentRole, ...]
    available: int
    needed: int
    #: The people qualified for the roles whose entry keeps them off duty that day.
    away: tuple[Member, ...]

    @property
    def short(self) -> bool:
        return self.available < self.needed


def _counts(
    members: Iterable[Member],
    day: date,
    role_sets: Iterable[tuple[AssignmentRole, ...]],
    needed: int,
) -> list[Staffing]:
    """The count for each set of roles that an entry leaves with no reserve.
    People eligible for none of the roles are not counted, and a team this
    small with everyone available has nothing to say about entries."""
    rows = []
    for roles in role_sets:
        qualified = [
            member for member in members if any(member.is_eligible(role, day) for role in roles)
        ]
        away = tuple(member for member in qualified if member.is_unavailable(day))
        available = len(qualified) - len(away)
        if away and available <= needed:
            rows.append(Staffing(day, roles, available, needed, away))
    return rows


def staffing_without_reserve(
    members: Iterable[Member], starts_on: date, ends_on: date
) -> list[Staffing]:
    """The days and roles of the range that entries leave with no reserve or
    short of people, by day.

    A day needs one person for each on-call role and two different people for
    the pair, as the generator requires; the pair speaks for its two roles
    when it is at least as badly off as either, otherwise each role speaks for
    itself. The 11-19 shift needs one person on a working day, who may be on
    call as well."""
    people = list(members)
    holidays = polish_holidays(starts_on, ends_on)
    result: list[Staffing] = []
    for offset in range((ends_on - starts_on).days + 1):
        day = starts_on + timedelta(days=offset)
        rows = _counts(people, day, [(role,) for role in ONCALL_ROLES], 1)
        pair = _counts(people, day, [ONCALL_ROLES], 2)
        if pair and all(pair[0].short >= row.short for row in rows):
            rows = pair
        if is_working_day(day, holidays):
            rows += _counts(people, day, [(AssignmentRole.late_shift,)], 1)
        result += rows
    return result
