"""The on-call rotation's own words, free of any framework.

Declared here and imported by the SQLAlchemy model modules, so the tables and
the domain speak the same vocabulary without the domain depending on the database.
Declaring them beside the SQLAlchemy tables instead would drag the ORM into
every pure module that needs a role name, `rules` and `fairness` included.
"""

from enum import StrEnum


class UserRole(StrEnum):
    viewer = "viewer"
    member = "member"
    coordinator = "coordinator"
    admin = "admin"


class AssignmentRole(StrEnum):
    primary = "primary"
    secondary = "secondary"
    late_shift = "late_shift"


#: How each role is named wherever people read it, mirroring
#: `frontend/src/lib/labels.ts`. „late_shift" is an internal identifier and
#: must never reach a reader.
ROLE_LABELS = {
    AssignmentRole.primary: "PRIMARY",
    AssignmentRole.secondary: "SECONDARY",
    AssignmentRole.late_shift: "11–19",
}

#: The roles that share one duty roster; the 11-19 shift is balanced on its own.
ONCALL_ROLES = (AssignmentRole.primary, AssignmentRole.secondary)


class ScheduleStatus(StrEnum):
    draft = "draft"
    proposed = "proposed"
    published = "published"
    superseded = "superseded"


class ScheduleOrigin(StrEnum):
    """Where a schedule came from: the generator, or a history import."""

    generated = "generated"
    imported = "imported"


class AvailabilityKind(StrEnum):
    """What a person reports about a day.

    `unavailable` and `leave` both keep the person off duty that day; they
    stay two entries because the team reads them apart: one is a constraint
    on a day at work, the other a whole day away. The other two are wishes.
    """

    unavailable = "unavailable"
    leave = "leave"
    prefer_not = "prefer_not"
    prefer = "prefer"

    @property
    def blocks_duty(self) -> bool:
        """Whether the person cannot hold a duty on a day with this entry."""
        return self in BLOCKING_KINDS


#: The kinds that keep a person off duty, for queries that cannot call a property.
BLOCKING_KINDS = frozenset({AvailabilityKind.unavailable, AvailabilityKind.leave})


class RotationMode(StrEnum):
    hybrid = "hybrid"
    daily = "daily"
    weekly = "weekly"


class LateShiftAnchor(StrEnum):
    secondary = "secondary"
    primary = "primary"
    independent = "independent"


class SwapStatus(StrEnum):
    pending_replacement = "pending_replacement"
    pending_coordinator = "pending_coordinator"
    approved = "approved"
    rejected = "rejected"
    cancelled = "cancelled"


class SwapSlotDirection(StrEnum):
    """Which way a slot of a swap travels: from the requester to the
    replacement, or back to the requester in return."""

    given = "given"
    returned = "returned"


class AuthSource(StrEnum):
    local = "local"
    ldap = "ldap"


class AccountTokenKind(StrEnum):
    activation = "activation"
    password_reset = "password_reset"


class FeedTokenKind(StrEnum):
    member = "member"
    share_link = "share_link"


class CalendarEventColor(StrEnum):
    blue = "blue"
    green = "green"
    amber = "amber"
    red = "red"
    violet = "violet"
    teal = "teal"
