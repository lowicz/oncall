"""HTTP contracts for schedule generation, drafts, and publication."""

import uuid
from datetime import date, datetime
from typing import Literal, TypedDict

from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator

from oncall.domain.scheduling.models import (
    QueuedGeneration,
    RunView,
    ScheduleSummary,
    ScheduleView,
)
from oncall.domain.scheduling.solver import total_time_budget
from oncall.domain.vocabulary import AssignmentRole, LateShiftAnchor, RotationMode
from oncall.i18n import translate
from oncall.presentation.assignments import AssignmentResponse
from oncall.presentation.rules import RuleViolationResponse
from oncall.rules import describe

#: Solver budget bounds. Below 5 s the model is barely built; above 300 s the
#: request outlives every proxy timeout in front of it.
MIN_SOLVE_SECONDS = 5
MAX_SOLVE_SECONDS = 300


class SchedulingPolicyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    rotation_mode: RotationMode
    fairness_weight: float
    continuity_weight: float
    preference_weight: float
    late_shift_anchor: LateShiftAnchor
    #: Budget of one ``solver.solve`` call.
    solve_seconds: float
    #: Whether a swap the replacement accepted still waits for a coordinator.
    coordinator_swap_approval_required: bool
    updated_at: datetime

    # mypy cannot type a decorator stacked on @property; Pydantic needs this order.
    @computed_field  # type: ignore[prop-decorator]
    @property
    def time_budget_seconds(self) -> float:
        """Hard wall-clock ceiling for one whole generation: a generation runs
        several solver passes in sequence, so this is what the coordinator
        actually waits for."""
        return total_time_budget(self.solve_seconds)


class SchedulingPolicyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rotation_mode: RotationMode
    fairness_weight: float | None = Field(default=None, ge=0, le=100)
    continuity_weight: float | None = Field(default=None, ge=0, le=100)
    preference_weight: float | None = Field(default=None, ge=0, le=100)
    late_shift_anchor: LateShiftAnchor | None = None
    solve_seconds: float | None = Field(default=None, ge=MIN_SOLVE_SECONDS, le=MAX_SOLVE_SECONDS)
    coordinator_swap_approval_required: bool | None = None


class GenerateScheduleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    starts_on: date
    ends_on: date

    @model_validator(mode="after")
    def validate_range(self) -> GenerateScheduleRequest:
        duration = (self.ends_on - self.starts_on).days
        if duration < 0:
            raise ValueError(translate("scheduling.run_range_reversed"))
        if duration > 34:
            raise ValueError(translate("scheduling.run_range_too_long"))
        return self


class ScheduleWarningResponse(BaseModel):
    """One warning about a schedule, with the source that produced it.

    Merging both sources into bare strings made the solver's own warnings
    indistinguishable from the coordinator's rule warnings, and the latter
    opened with the word „Korekta" even where nobody had corrected anything.
    """

    #: „solver" - what CP-SAT had to give up; „rules" - a hard rule the
    #: schedule breaks as it stands.
    source: Literal["solver", "rules"]
    message: str
    #: Who breaks the rule and on which days; only a „rules" warning has them.
    member_name: str | None = None
    days: list[date] = Field(default_factory=list)


class UnavailabilityConflictResponse(BaseModel):
    """One assignment that lands on an `unavailable` or `leave` entry of the person assigned.

    Structured, not prerendered, because the draft matrix counts people and the
    409 detail renders sentences from the same list.
    """

    service_date: date
    role: AssignmentRole
    assignee_name: str


class DraftAssignmentResponse(AssignmentResponse):
    """A draft slot with its holder's id, so two people of one name stay apart."""

    member_id: uuid.UUID | None


class DraftScheduleResponse(BaseModel):
    id: uuid.UUID
    name: str
    starts_on: date
    ends_on: date
    status: str
    version: int
    rotation_mode: RotationMode
    solver_status: str
    acceptance_floor: int | None = None
    fairness_proven: bool = False
    continuity_gap: float | None = None
    assignments: list[DraftAssignmentResponse]
    warnings: list[ScheduleWarningResponse] = Field(default_factory=list)
    unavailability_conflicts: list[UnavailabilityConflictResponse] = Field(default_factory=list)
    uncovered_before: list[date] = Field(default_factory=list)
    stale_changes_count: int = 0


class ScheduleSummaryResponse(BaseModel):
    """A schedule without its assignments, for the drafts listing."""

    id: uuid.UUID
    name: str
    starts_on: date
    ends_on: date
    status: str
    version: int
    rotation_mode: RotationMode
    solver_status: str
    assignment_count: int
    override_count: int
    created_at: datetime | None


class ScheduleTransitionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)
    acknowledge_lost_changes: bool = False
    acknowledge_gap: bool = False
    acknowledge_rest_violations: bool = False
    change_resolutions: dict[str, Literal["draft", "change"]] = Field(default_factory=dict)


class PublishChangeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    service_date: date
    role: AssignmentRole
    previous_assignee_name: str
    new_assignee_name: str
    source: str
    original_assignee_name: str | None = None
    reason: str | None = None


class PublishPendingSwapResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    service_date: date
    role: AssignmentRole
    requester_name: str
    replacement_name: str
    status: str


class PublishPreviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    lost_changes: list[PublishChangeResponse]
    carried_changes: list[PublishChangeResponse] = Field(default_factory=list)
    pending_swaps: list[PublishPendingSwapResponse]
    uncovered_before: list[date] = Field(default_factory=list)
    stale_changes_count: int = 0
    rest_violations: list[RuleViolationResponse] = Field(default_factory=list)


class DraftOverrideLine(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: AssignmentRole
    replacement_member_id: uuid.UUID


class DraftOverrideRequest(BaseModel):
    """The roles of one draft day handed over as one decision: one person
    taking one or more roles, or two people trading places."""

    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)
    service_date: date
    assignments: list[DraftOverrideLine] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def one_line_per_role(self) -> DraftOverrideRequest:
        if len({item.role for item in self.assignments}) < len(self.assignments):
            raise ValueError(translate("history.duplicate_role"))
        return self


class RunResponse(TypedDict):
    id: uuid.UUID
    starts_on: date
    ends_on: date
    status: str
    progress: int
    schedule_id: uuid.UUID | None
    error: str | None
    conflicts: list[str] | None
    created_at: datetime
    started_at: datetime | None
    solve_seconds: float
    queue_position: int | None
    estimated_start_seconds: int | None


class QueuedRunResponse(RunResponse):
    uncovered_before: list[date]


def run_response(view: RunView) -> RunResponse:
    run = view.run
    return {
        "id": run.id,
        "starts_on": run.starts_on,
        "ends_on": run.ends_on,
        "status": run.status,
        "progress": run.progress,
        "schedule_id": run.schedule_id,
        "error": run.error,
        "conflicts": list(run.conflicts) if run.conflicts is not None else None,
        "created_at": run.created_at,
        "started_at": run.started_at,
        "solve_seconds": view.solve_seconds,
        "queue_position": view.queue_position,
        "estimated_start_seconds": view.estimated_start_seconds,
    }


def queued_run_response(queued: QueuedGeneration) -> QueuedRunResponse:
    return {
        **run_response(queued.view),
        "uncovered_before": list(queued.uncovered_before),
    }


def schedule_response(view: ScheduleView) -> DraftScheduleResponse:
    """The draft as the generator screen sees it."""
    schedule = view.schedule
    return DraftScheduleResponse(
        id=schedule.id,
        name=schedule.name,
        starts_on=schedule.starts_on,
        ends_on=schedule.ends_on,
        status=schedule.status.value,
        version=schedule.version,
        rotation_mode=schedule.rotation_mode or RotationMode.hybrid,
        solver_status=schedule.solver_status or "UNKNOWN",
        acceptance_floor=schedule.acceptance_floor,
        fairness_proven=schedule.fairness_proven,
        continuity_gap=schedule.continuity_gap,
        assignments=[
            DraftAssignmentResponse(
                service_date=item.service_date,
                role=item.role,
                assignee_name=item.assignee_name,
                member_id=item.member_id,
                is_override=item.is_override,
            )
            for item in sorted(
                schedule.assignments,
                key=lambda assignment: (assignment.service_date, assignment.role.value),
            )
        ],
        warnings=[
            ScheduleWarningResponse(source="solver", message=message)
            for message in schedule.solver_warnings
        ]
        + [
            ScheduleWarningResponse(
                source="rules",
                message=describe(violation),
                member_name=violation.member_name,
                days=list(violation.days),
            )
            for violation in view.rule_warnings
        ],
        unavailability_conflicts=[
            UnavailabilityConflictResponse(
                service_date=item.service_date,
                role=item.role,
                assignee_name=item.assignee_name,
            )
            for item in view.unavailability_conflicts
        ],
        uncovered_before=list(view.uncovered_before),
        stale_changes_count=view.stale_changes_count,
    )


def schedule_summary_response(item: ScheduleSummary) -> ScheduleSummaryResponse:
    return ScheduleSummaryResponse(
        id=item.id,
        name=item.name,
        starts_on=item.starts_on,
        ends_on=item.ends_on,
        status=item.status.value,
        version=item.version,
        rotation_mode=item.rotation_mode or RotationMode.hybrid,
        solver_status=item.solver_status or "UNKNOWN",
        assignment_count=item.assignment_count,
        override_count=item.override_count,
        created_at=item.created_at,
    )
