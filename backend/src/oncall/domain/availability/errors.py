from datetime import date

from oncall.domain.errors import DomainError
from oncall.domain.vocabulary import ROLE_LABELS, AssignmentRole


class TeamMemberNotFound(DomainError):
    def __init__(self) -> None:
        super().__init__("availability.team_member_not_found")


class AvailabilityRangeReversed(DomainError):
    def __init__(self) -> None:
        super().__init__("availability.range_reversed")


class AvailabilityRangeTooLong(DomainError):
    def __init__(self) -> None:
        super().__init__("availability.range_too_long")


class AvailabilityInThePast(DomainError):
    def __init__(self) -> None:
        super().__init__("availability.in_the_past")


class PastLeaveTooOld(DomainError):
    """A leave written or cleared after the fact reaches no further back
    than the fairness window it changes."""

    def __init__(self) -> None:
        super().__init__("availability.past_leave_too_old")


class LeaveOnServedDuty(DomainError):
    """The person held a duty on a day that has passed, so a leave there would
    record them as away and on duty at once."""

    def __init__(self, day: date, roles: list[AssignmentRole]) -> None:
        super().__init__(
            "availability.leave_on_served_duty",
            day=day.strftime("%d-%m-%Y"),
            roles=", ".join(ROLE_LABELS[role] for role in roles),
        )


class AvailabilityAlreadyExists(DomainError):
    def __init__(self) -> None:
        super().__init__("availability.already_exists")


class AvailabilityOverlaps(DomainError):
    def __init__(self) -> None:
        super().__init__("availability.overlaps")


class AvailabilityEntryNotFound(DomainError):
    def __init__(self) -> None:
        super().__init__("availability.entry_not_found")


class AvailabilityUndoNotFound(DomainError):
    def __init__(self) -> None:
        super().__init__("availability.undo_not_found")
