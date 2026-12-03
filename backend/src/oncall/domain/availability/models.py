import uuid
from dataclasses import dataclass
from datetime import date, datetime

from oncall.domain.roster import Duty
from oncall.domain.staffing import Staffing
from oncall.domain.team import Actor, Member
from oncall.domain.vocabulary import AvailabilityKind

#: The longest span a single entry may cover.
MAX_ENTRY_DAYS = 366

KIND_LABELS = {
    AvailabilityKind.unavailable: "nie mogę",
    AvailabilityKind.leave: "urlop",
    AvailabilityKind.prefer_not: "wolę nie",
    AvailabilityKind.prefer: "chętnie wezmę",
}


@dataclass(frozen=True)
class OwnMember:
    """The actor's own rotation member."""


@dataclass(frozen=True)
class MemberById:
    """A member a coordinator acts for."""

    member_id: uuid.UUID


#: Whose availability an operation is about.
MemberRef = OwnMember | MemberById


@dataclass(frozen=True)
class AvailabilityDeclaration:
    actor: Actor
    member: MemberRef
    kind: AvailabilityKind
    starts_on: date
    ends_on: date
    note: str | None = None


@dataclass(frozen=True)
class AvailabilityRangeReplacement:
    """One brush stroke that replaces everything inside its date range.

    A missing kind clears the range while preserving the parts of existing
    entries that lie outside it.
    """

    actor: Actor
    member: MemberRef
    starts_on: date
    ends_on: date
    kind: AvailabilityKind | None
    note: str | None = None
    #: The client's name for this stroke; with it the range's previous
    #: entries are kept for an Undo, and the stroke's e-mails wait for the
    #: Undo window.
    undo_id: uuid.UUID | None = None


@dataclass(frozen=True)
class AvailabilityRangeUndo:
    """Put back what one stroke, named by its `undo_id`, replaced."""

    actor: Actor
    member: MemberRef
    undo_id: uuid.UUID


@dataclass(frozen=True)
class AvailabilityWithdrawal:
    actor: Actor
    member: MemberRef
    entry_id: uuid.UUID


@dataclass(frozen=True)
class AvailabilityQuery:
    actor: Actor
    member: MemberRef
    starts_on: date | None = None
    ends_on: date | None = None


@dataclass(frozen=True)
class NewAvailabilityEntry:
    member_id: uuid.UUID
    created_by_user_id: uuid.UUID | None
    kind: AvailabilityKind
    starts_on: date
    ends_on: date
    note: str | None
    #: When the entry this one is a part of was written; None for an entry
    #: written now.
    created_at: datetime | None = None


@dataclass(frozen=True)
class AvailabilityEntry:
    id: uuid.UUID
    member_id: uuid.UUID
    kind: AvailabilityKind
    starts_on: date
    ends_on: date
    note: str | None
    created_at: datetime
    created_by_user_id: uuid.UUID | None
    #: Display name of `created_by_user_id`, when that account still exists.
    created_by_name: str | None

    def filed_for(self, member: Member) -> str | None:
        """Who filed the entry, named only when it was not the member's own
        account (a coordinator filing on their behalf)."""
        if self.created_by_user_id is None or self.created_by_user_id == member.user_id:
            return None
        return self.created_by_name


@dataclass(frozen=True)
class RangeSnapshot:
    """What a painted range held before the stroke: the parts of the entries
    inside it, each with its author and reason. Only the account that painted
    may restore it, and only once."""

    id: uuid.UUID
    member_id: uuid.UUID
    actor_user_id: uuid.UUID
    starts_on: date
    ends_on: date
    entries: tuple[NewAvailabilityEntry, ...]


@dataclass(frozen=True)
class StaffingNote:
    """A day on which the entry just saved is one of those that leave roles
    with no reserve. It is told to whoever saved it; it never refuses the
    entry."""

    staffing: Staffing
    #: Whether a schedule already covers the day, or the generator has yet to fill it.
    scheduled: bool
    #: The others counted away that day who are on leave, by name.
    also_on_leave: tuple[str, ...]


@dataclass(frozen=True)
class AvailabilityDeclared:
    entry: AvailabilityEntry
    member: Member
    on_behalf: bool
    #: Duties the member holds inside an entry that blocks duty; it does not
    #: remove them.
    duty_conflicts: tuple[Duty, ...]
    warning: str | None
    staffing: tuple[StaffingNote, ...] = ()


@dataclass(frozen=True)
class MemberAvailability:
    member: Member
    entries: tuple[AvailabilityEntry, ...]
