"""Business-event triggers that enqueue notifications in the caller's transaction."""

import logging
import uuid
from collections.abc import Iterable, Sequence
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from oncall.config import get_settings
from oncall.coverage import coverage_ended
from oncall.domain.clock import as_utc, utc_now
from oncall.domain.digest import DutyDigest
from oncall.domain.forwarding.job import ForwardingFailure, ForwardingTarget
from oncall.domain.forwarding.models import ForwardingMode, ForwardingOutcome, NumberHandover
from oncall.domain.handover import NoticeTiming, RotationNotice
from oncall.domain.roster import Slot
from oncall.domain.scheduling.models import ScheduledDuty
from oncall.domain.vocabulary import AssignmentRole, UserRole
from oncall.infrastructure.sqlalchemy.access_models import User
from oncall.infrastructure.sqlalchemy.forwarding_models import (
    CallForwardingSettings,
    CallForwardingState,
)
from oncall.infrastructure.sqlalchemy.team_models import TeamMember
from oncall.notifications import templates
from oncall.notifications.base import NotificationMessage
from oncall.notifications.layout import Brand
from oncall.notifications.service import (
    UNDO_WINDOW,
    cancel_notifications,
    enqueue_notification,
)
from oncall.notifications.templates import NumberSwitched, RenderedEmail
from oncall.rules import RuleViolation

logger = logging.getLogger(__name__)

#: The order a day's roles are read in: PRIMARY, SECONDARY, 11–19.
_ROLE_ORDER = {role: index for index, role in enumerate(AssignmentRole)}


def _undo_key(changes: Iterable[tuple[date, AssignmentRole, str, str]]) -> str:
    """A stable identity for one correction, independent of batch row order."""
    canonical = sorted(
        (service_date.isoformat(), role.value, previous_name, new_name)
        for service_date, role, previous_name, new_name in changes
    )
    return uuid.uuid5(uuid.NAMESPACE_URL, f"oncall:notification-undo:{canonical!r}").hex


def _inverse_undo_key(changes: Iterable[tuple[date, AssignmentRole, str, str]]) -> str:
    return _undo_key(
        (service_date, role, new_name, previous_name)
        for service_date, role, previous_name, new_name in changes
    )


def _duty_conflict_key(
    member_name: str, duties: Iterable[tuple[date, AssignmentRole]], *, leave: bool
) -> str:
    """A stable identity for one collision: whose entry, of which kind, on which duties."""
    canonical = sorted((day.isoformat(), role.value) for day, role in duties)
    news = f"oncall:availability-duty:{member_name}:{leave}:{canonical!r}"
    return uuid.uuid5(uuid.NAMESPACE_URL, news).hex


def _swap_undo_key(swap_id: uuid.UUID) -> str:
    """The request's mail to the replacement, which a withdrawal in time cancels."""
    return f"swap-requested:{swap_id}"


def availability_undo_key(undo_id: uuid.UUID) -> str:
    """A painted range's mails, which its Undo in time cancels."""
    return f"availability-range:{undo_id}"


def _upcoming(
    changes: list[tuple[date, AssignmentRole, str, str]], now: datetime
) -> list[tuple[date, AssignmentRole, str, str]]:
    """The changes a correction mails about: tidying up a duty whose cover
    has ended tells nobody, the audit trail keeps its reason."""
    return [change for change in changes if not coverage_ended(change[0], change[1], now)]


def _held(undo_id: uuid.UUID | None) -> tuple[dict, datetime | None]:
    """The context and delay of a stroke's mail: with an Undo it waits for
    the window, without one it goes at once."""
    if undo_id is None:
        return {}, None
    return {"undo_key": availability_undo_key(undo_id)}, utc_now() + UNDO_WINDOW


def _message(recipient: str, rendered: RenderedEmail, context: dict) -> NotificationMessage:
    return NotificationMessage(
        channel="email",
        recipient=recipient,
        subject=rendered.subject,
        body=rendered.text,
        html_body=rendered.html,
        context=context,
    )


async def _emails_for_names(db: AsyncSession, names: Iterable[str]) -> dict[str, str]:
    """Resolve team-member display names to active user e-mail addresses."""
    unique_names = {name for name in names if name}
    if not unique_names:
        return {}
    rows = (
        await db.execute(
            select(TeamMember.display_name, User.email)
            .join(User, TeamMember.user_id == User.id)
            .where(
                TeamMember.display_name.in_(unique_names),
                User.is_active.is_(True),
                User.email.is_not(None),
            )
        )
    ).all()
    return {display_name: email for display_name, email in rows if email}


async def _enqueue_for(
    db: AsyncSession,
    emails: dict[str, str],
    *,
    names: Iterable[str],
    build,
    dedup_key: str | None = None,
    context: dict | None = None,
    send_after: datetime | None = None,
) -> None:
    """Enqueue one message per recipient that has a known e-mail address."""
    for name in dict.fromkeys(names):
        recipient = emails.get(name)
        if recipient is None:
            logger.info("No e-mail for %s; notification skipped", name)
            continue
        key = f"{dedup_key}:{name}" if dedup_key else None
        await enqueue_notification(
            db,
            _message(recipient, build(), {**(context or {}), "member": name}),
            dedup_key=key,
            send_after=send_after,
        )


async def _active_coordinators(db: AsyncSession) -> list[User]:
    """Every coordinator or admin who can be written to."""
    return list(
        (
            await db.scalars(
                select(User).where(
                    User.role.in_((UserRole.coordinator, UserRole.admin)),
                    User.is_active.is_(True),
                    User.email.is_not(None),
                )
            )
        ).all()
    )


async def _enqueue_for_coordinators(
    db: AsyncSession,
    rendered: RenderedEmail,
    *,
    except_names: tuple[str, str],
    dedup_prefix: str,
    context: dict,
) -> None:
    """One copy per coordinator who is not one of the two parties."""
    for coordinator in await _active_coordinators(db):
        if coordinator.display_name in except_names:
            continue
        await enqueue_notification(
            db,
            _message(coordinator.email or "", rendered, context),
            dedup_key=f"{dedup_prefix}:{coordinator.id}",
        )


async def enqueue_forwarding_alert(
    db: AsyncSession,
    target: ForwardingTarget,
    *,
    cause: ForwardingFailure,
    applied_number: str | None,
    applied_at: datetime | None,
    dedup_prefix: str,
) -> int:
    """Queue one critical copy for every operator, the PRIMARY person and,
    during a handover, the person who took the number over."""
    settings = get_settings()
    rendered = templates.forwarding_failed(
        target=target,
        cause=cause,
        applied_number=applied_number,
        applied_at=applied_at,
        switch_url=settings.oncall_switch_url,
        app=Brand.from_settings(settings),
    )
    recipients = {user.id: user for user in await _active_coordinators(db)}
    people = [target.member_id, target.receiver.member_id if target.receiver else None]
    for person in await _member_accounts(db, [each for each in people if each is not None]):
        recipients[person.id] = person
    queued = 0
    for recipient in recipients.values():
        row = await enqueue_notification(
            db,
            _message(
                recipient.email or "",
                rendered,
                {
                    "event": "forwarding_failed",
                    "day": target.day.isoformat(),
                    "cause": cause.value,
                },
            ),
            dedup_key=f"{dedup_prefix}:{recipient.id}",
        )
        queued += row is not None
    return queued


async def _member_accounts(db: AsyncSession, member_ids: list[uuid.UUID]) -> list[User]:
    """The active accounts of these members that can be written to."""
    return list(
        (
            await db.scalars(
                select(User)
                .join(TeamMember, TeamMember.user_id == User.id)
                .where(
                    TeamMember.id.in_(member_ids),
                    User.is_active.is_(True),
                    User.email.is_not(None),
                )
            )
        ).all()
    )


async def notify_handover_ended_by_roster_change(
    db: AsyncSession, handover: NumberHandover, *, primary_name: str | None
) -> None:
    """Tell both people of a handover that a correction ended it."""
    rendered = templates.handover_ended_by_roster_change(
        handover=handover, primary_name=primary_name, app=Brand.from_settings(get_settings())
    )
    for person in await _member_accounts(db, [handover.from_member_id, handover.to_member_id]):
        await enqueue_notification(
            db,
            _message(
                person.email or "",
                rendered,
                {"event": "handover_ended", "day": handover.day.isoformat()},
            ),
            dedup_key=f"handover-ended:{handover.id}:{person.id}",
        )


async def enqueue_forwarding_recovered(
    db: AsyncSession, target: ForwardingTarget, *, alerted_for: str
) -> int:
    """Queue the all-clear for operators, not the PRIMARY recipient."""
    rendered = templates.forwarding_recovered(
        target=target, app=Brand.from_settings(get_settings())
    )
    queued = 0
    for recipient in await _active_coordinators(db):
        row = await enqueue_notification(
            db,
            _message(
                recipient.email or "",
                rendered,
                {"event": "forwarding_recovered", "day": target.day.isoformat()},
            ),
            dedup_key=f"forwarding-recovered:{alerted_for}:{recipient.id}",
        )
        queued += row is not None
    return queued


async def notify_swap_requested(
    db: AsyncSession,
    *,
    swap_id: uuid.UUID,
    service_date: date,
    role: AssignmentRole,
    slots: Sequence[Slot] = (),
    return_slots: Sequence[Slot] = (),
    requester_name: str,
    replacement_name: str,
    violations: Sequence[RuleViolation],
) -> None:
    """`violations` here and in the triggers below are the hard rules the
    swap breaks knowingly; the mails that lead to a decision name them.
    `slots` are every slot the requester gives and `return_slots` the ones
    taken in exchange: a mail names all of them once more than one moves.
    The mail waits for the Undo window, so a request withdrawn right after
    it was sent never reaches the replacement."""
    settings = get_settings()
    emails = await _emails_for_names(db, [replacement_name])
    await _enqueue_for(
        db,
        emails,
        names=[replacement_name],
        build=lambda: templates.swap_requested(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            requester_name=requester_name,
            violations=violations,
            app=Brand.from_settings(settings),
        ),
        context={
            "event": "swap_requested",
            "service_date": service_date.isoformat(),
            "undo_key": _swap_undo_key(swap_id),
        },
        send_after=utc_now() + UNDO_WINDOW,
    )


async def notify_swap_accepted(
    db: AsyncSession,
    *,
    service_date: date,
    role: AssignmentRole,
    slots: Sequence[Slot] = (),
    return_slots: Sequence[Slot] = (),
    requester_name: str,
    replacement_name: str,
    violations: Sequence[RuleViolation],
) -> None:
    settings = get_settings()
    emails = await _emails_for_names(db, [requester_name])
    await _enqueue_for(
        db,
        emails,
        names=[requester_name],
        build=lambda: templates.swap_accepted(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            replacement_name=replacement_name,
            app=Brand.from_settings(settings),
        ),
        context={"event": "swap_accepted", "service_date": service_date.isoformat()},
    )
    await _enqueue_for_coordinators(
        db,
        templates.swap_pending_coordinator(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            requester_name=requester_name,
            replacement_name=replacement_name,
            violations=violations,
            app=Brand.from_settings(settings),
        ),
        except_names=(requester_name, replacement_name),
        dedup_prefix=f"swap-pending:{service_date.isoformat()}:{role.value}",
        context={"event": "swap_pending_coordinator", "service_date": service_date.isoformat()},
    )


async def notify_swap_rejected(
    db: AsyncSession,
    *,
    service_date: date,
    role: AssignmentRole,
    slots: Sequence[Slot] = (),
    return_slots: Sequence[Slot] = (),
    requester_name: str,
    replacement_name: str,
    reason: str | None,
    by_coordinator: bool,
) -> None:
    settings = get_settings()
    recipients = [requester_name] + ([replacement_name] if by_coordinator else [])
    emails = await _emails_for_names(db, recipients)
    await _enqueue_for(
        db,
        emails,
        names=recipients,
        build=lambda: templates.swap_rejected(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            requester_name=requester_name,
            replacement_name=replacement_name,
            reason=reason,
            by_coordinator=by_coordinator,
            app=Brand.from_settings(settings),
        ),
        context={"event": "swap_rejected", "service_date": service_date.isoformat()},
    )


async def notify_swap_cancelled(
    db: AsyncSession,
    *,
    swap_id: uuid.UUID,
    service_date: date,
    role: AssignmentRole,
    slots: Sequence[Slot] = (),
    return_slots: Sequence[Slot] = (),
    requester_name: str,
    replacement_name: str,
    reason: str | None,
) -> None:
    """A replacement whose request mail was still held learns of neither."""
    settings = get_settings()
    if replacement_name in await cancel_notifications(db, undo_key=_swap_undo_key(swap_id)):
        return
    emails = await _emails_for_names(db, [replacement_name])
    await _enqueue_for(
        db,
        emails,
        names=[replacement_name],
        build=lambda: templates.swap_cancelled(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            requester_name=requester_name,
            reason=reason,
            app=Brand.from_settings(settings),
        ),
        context={"event": "swap_cancelled", "service_date": service_date.isoformat()},
    )


async def notify_swap_cancelled_by_publication(
    db: AsyncSession,
    *,
    service_date: date,
    role: AssignmentRole,
    slots: Sequence[Slot] = (),
    return_slots: Sequence[Slot] = (),
    requester_name: str,
    replacement_name: str,
    swap_id: uuid.UUID,
) -> None:
    """Tell both participants when a publication makes their request obsolete;
    a replacement whose request mail was still held learns of neither."""
    settings = get_settings()
    names = [requester_name]
    if replacement_name not in await cancel_notifications(db, undo_key=_swap_undo_key(swap_id)):
        names.append(replacement_name)
    emails = await _emails_for_names(db, names)
    await _enqueue_for(
        db,
        emails,
        names=names,
        build=lambda: templates.swap_cancelled(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            requester_name=requester_name,
            reason="Grafik zastąpiony nową publikacją",
            app=Brand.from_settings(settings),
        ),
        dedup_key=f"swap-publication-cancelled:{swap_id}",
        context={
            "event": "swap_cancelled_by_publication",
            "service_date": service_date.isoformat(),
        },
    )


async def notify_swap_approved(
    db: AsyncSession,
    *,
    service_date: date,
    role: AssignmentRole,
    slots: Sequence[Slot] = (),
    return_slots: Sequence[Slot] = (),
    requester_name: str,
    replacement_name: str,
    violations: Sequence[RuleViolation],
) -> None:
    settings = get_settings()
    emails = await _emails_for_names(db, [requester_name, replacement_name])
    await _enqueue_for(
        db,
        emails,
        names=[requester_name, replacement_name],
        build=lambda: templates.swap_approved(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            requester_name=requester_name,
            replacement_name=replacement_name,
            violations=violations,
            app=Brand.from_settings(settings),
        ),
        context={"event": "swap_approved", "service_date": service_date.isoformat()},
    )


async def notify_swap_recorded(
    db: AsyncSession,
    *,
    service_date: date,
    role: AssignmentRole,
    slots: Sequence[Slot] = (),
    return_slots: Sequence[Slot] = (),
    requester_name: str,
    replacement_name: str,
    swap_id: uuid.UUID,
    violations: Sequence[RuleViolation],
) -> None:
    """A swap the replacement's acceptance wrote into the schedule: both
    parties learn it is in force, and every coordinator is told, with
    nothing to decide."""
    settings = get_settings()
    names = [requester_name, replacement_name]
    emails = await _emails_for_names(db, names)
    await _enqueue_for(
        db,
        emails,
        names=names,
        build=lambda: templates.swap_recorded(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            requester_name=requester_name,
            replacement_name=replacement_name,
            violations=violations,
            app=Brand.from_settings(settings),
        ),
        dedup_key=f"swap-recorded:{swap_id}",
        context={"event": "swap_recorded", "service_date": service_date.isoformat()},
    )
    await _enqueue_for_coordinators(
        db,
        templates.swap_recorded_for_coordinator(
            service_date=service_date,
            role=role,
            slots=slots,
            return_slots=return_slots,
            requester_name=requester_name,
            replacement_name=replacement_name,
            violations=violations,
            app=Brand.from_settings(settings),
        ),
        except_names=(requester_name, replacement_name),
        dedup_prefix=f"swap-recorded-fyi:{swap_id}",
        context={"event": "swap_recorded_fyi", "service_date": service_date.isoformat()},
    )


async def notify_schedule_published(
    db: AsyncSession,
    *,
    name: str,
    starts_on: date,
    ends_on: date,
    duties: Iterable[ScheduledDuty],
) -> None:
    """One e-mail per team member active in the range, listing only their own
    duties from `duties` (the published slots)."""
    settings = get_settings()
    rows = (
        await db.execute(
            select(TeamMember.id, TeamMember.display_name, User.email)
            .join(User, TeamMember.user_id == User.id)
            .where(
                TeamMember.active_from <= ends_on,
                (TeamMember.active_until.is_(None)) | (TeamMember.active_until >= starts_on),
                User.is_active.is_(True),
                User.email.is_not(None),
            )
        )
    ).all()
    in_order = sorted(duties, key=lambda duty: (duty.service_date, _ROLE_ORDER[duty.role]))
    for member_id, display_name, email in rows:
        if not email:
            continue
        own = [
            (duty.service_date, duty.role)
            for duty in in_order
            if (
                duty.member_id == member_id
                if duty.member_id is not None
                else duty.assignee_name == display_name
            )
        ]
        await _enqueue_for(
            db,
            {display_name: email},
            names=[display_name],
            build=lambda own=own: templates.schedule_published(
                name=name,
                starts_on=starts_on,
                ends_on=ends_on,
                duties=own,
                app=Brand.from_settings(settings),
            ),
            context={"event": "schedule_published", "starts_on": starts_on.isoformat()},
        )


async def notify_availability_duty_conflict(
    db: AsyncSession,
    *,
    member_name: str,
    duties: list[tuple[date, AssignmentRole]],
    leave: bool = False,
    undo_id: uuid.UUID | None = None,
) -> None:
    settings = get_settings()
    held, send_after = _held(undo_id)
    coordinators = (
        await db.scalars(
            select(User).where(
                User.role.in_((UserRole.coordinator, UserRole.admin)),
                User.is_active.is_(True),
                User.email.is_not(None),
            )
        )
    ).all()
    conflict = templates.availability_duty_conflict(
        member_name=member_name,
        duties=duties,
        app=Brand.from_settings(settings),
        leave=leave,
    )
    first_day = min(day for day, _ in duties)
    key = _duty_conflict_key(member_name, duties, leave=leave)
    for coordinator in coordinators:
        await enqueue_notification(
            db,
            _message(
                coordinator.email or "",
                conflict,
                {
                    "event": "availability_duty_conflict",
                    "member": member_name,
                    "starts_on": first_day.isoformat(),
                    **held,
                },
            ),
            dedup_key=f"availability-duty:{key}:{coordinator.id}",
            send_after=send_after,
        )


async def notify_availability_created_on_behalf(
    db: AsyncSession,
    *,
    coordinator_name: str,
    member_name: str,
    kind_label: str,
    starts_on: date,
    ends_on: date,
    note: str | None,
    leave: bool = False,
    after_the_fact: bool = False,
    undo_id: uuid.UUID | None = None,
) -> None:
    """Tell the member that a coordinator filed availability in their name."""
    settings = get_settings()
    held, send_after = _held(undo_id)
    emails = await _emails_for_names(db, [member_name])
    await _enqueue_for(
        db,
        emails,
        names=[member_name],
        build=lambda: templates.availability_created_on_behalf(
            coordinator_name=coordinator_name,
            kind_label=kind_label,
            starts_on=starts_on,
            ends_on=ends_on,
            note=note,
            app=Brand.from_settings(settings),
            leave=leave,
            after_the_fact=after_the_fact,
        ),
        context={
            "event": "availability_created_on_behalf",
            "starts_on": starts_on.isoformat(),
            **held,
        },
        send_after=send_after,
    )


async def notify_assignment_overridden(
    db: AsyncSession,
    *,
    changes: list[tuple[date, AssignmentRole, str, str]],
) -> None:
    """One mail per person a correction of one day's roles touched, listing
    only the slots they gave up or took over: SECONDARY and 11-19 taken over
    together read as one change. A duty whose cover has ended mails nobody."""
    settings = get_settings()
    now = utc_now()
    cancelled = await cancel_notifications(db, undo_key=_inverse_undo_key(changes), now=now)
    upcoming = _upcoming(changes, now)
    names = [
        name
        for name in dict.fromkeys(name for change in upcoming for name in change[2:])
        if name not in cancelled
    ]
    emails = await _emails_for_names(db, names)
    mode = await db.scalar(select(CallForwardingSettings.mode).limit(1))
    for name in names:
        own = [change for change in upcoming if name in change[2:]]
        await _enqueue_for(
            db,
            emails,
            names=[name],
            build=lambda own=own: templates.assignment_overridden(
                changes=own,
                app=Brand.from_settings(settings),
                automatic=mode is ForwardingMode.live,
            ),
            context={
                "event": "assignment_overridden",
                "service_date": changes[0][0].isoformat(),
                "undo_key": _undo_key(changes),
            },
            send_after=now + UNDO_WINDOW,
        )


async def notify_assignments_changed_by_publication(
    db: AsyncSession,
    *,
    changes: list[tuple[date, AssignmentRole, str, str]],
    schedule_id: uuid.UUID,
) -> None:
    if not changes:
        return
    settings = get_settings()
    names = list(
        dict.fromkeys(
            name for _, _, previous_name, new_name in changes for name in (previous_name, new_name)
        )
    )
    emails = await _emails_for_names(db, names)
    await _enqueue_for(
        db,
        emails,
        names=names,
        build=lambda: templates.assignments_changed_by_publication(
            changes=changes,
            app=Brand.from_settings(settings),
        ),
        dedup_key=f"publication-assignments:{schedule_id}",
        context={
            "event": "assignment_changed_by_publication",
            "changes": [
                {
                    "service_date": service_date.isoformat(),
                    "role": role.value,
                    "previous_name": previous_name,
                    "new_name": new_name,
                }
                for service_date, role, previous_name, new_name in changes
            ],
        },
    )


async def notify_assignments_overridden_in_batch(
    db: AsyncSession,
    *,
    changes: list[tuple[date, AssignmentRole, str, str]],
    reason: str | None,
    role_swap: bool = False,
) -> None:
    """One mail per person a batch correction touched, listing only the slots
    they gave up or took over. Like a single correction it is not
    de-duplicated: two batches on one schedule are two decisions. A role swap
    reads as one: „Zamiana ról" instead of a list of corrections. A duty
    whose cover has ended mails nobody."""
    settings = get_settings()
    now = utc_now()
    upcoming = _upcoming(changes, now)
    names = list(
        dict.fromkeys(
            name for _, _, previous_name, new_name in upcoming for name in (previous_name, new_name)
        )
    )
    cancelled = await cancel_notifications(db, undo_key=_inverse_undo_key(changes), now=now)
    names = [name for name in names if name not in cancelled]
    emails = await _emails_for_names(db, names)
    send_after = now + UNDO_WINDOW
    undo_key = _undo_key(changes)
    # A swap always moves PRIMARY, so it says who switches the number.
    automatic = (
        role_swap
        and await db.scalar(select(CallForwardingSettings.mode).limit(1)) is ForwardingMode.live
    )
    for name in names:
        own = [change for change in upcoming if name in change[2:]]
        await _enqueue_for(
            db,
            emails,
            names=[name],
            build=lambda own=own: (
                templates.roles_swapped(
                    changes=own,
                    reason=reason,
                    app=Brand.from_settings(settings),
                    automatic=automatic,
                )
                if role_swap
                else templates.assignments_overridden_in_batch(
                    changes=own, reason=reason or "", app=Brand.from_settings(settings)
                )
            ),
            context={
                "event": "roles_swapped" if role_swap else "assignments_overridden_in_batch",
                "undo_key": undo_key,
                "changes": [
                    {
                        "service_date": service_date.isoformat(),
                        "role": role.value,
                        "previous_name": previous_name,
                        "new_name": new_name,
                    }
                    for service_date, role, previous_name, new_name in own
                ],
            },
            send_after=send_after,
        )


#: The outcomes after which the state row names the number WCO forwards to.
_CONFIRMED_OUTCOMES = (ForwardingOutcome.applied, ForwardingOutcome.unchanged)


async def _number_switched_to(db: AsyncSession, notice: RotationNotice) -> NumberSwitched | None:
    """WCO's confirmation that the number forwards to the notice's person for
    its day, as the last forwarding pass recorded it; None until then."""
    state = await db.scalar(select(CallForwardingState).limit(1))
    if (
        state is None
        or state.last_outcome not in _CONFIRMED_OUTCOMES
        or state.desired_for_day != notice.starts_on
        or state.applied_member_name != notice.assignee_name
        or state.applied_number is None
        or state.applied_at is None
    ):
        return None
    return NumberSwitched(state.applied_number, as_utc(state.applied_at))


async def enqueue_rotation_notice(db: AsyncSession, notice: RotationNotice) -> int:
    """Queue one rotation notice for the person starting its segments, at
    most once per timing, first day and person; answers how many were queued.

    While the worker switches the number, the first day's notice of a PRIMARY
    is queued only once the forwarding pass has read this person's number for
    the day back from WCO, and then says so; until then the scan answers 0
    and the next cycle asks again.

    The key names the team member rather than the label, so it stays within
    the column however long a name is.
    """
    settings = get_settings()
    recipient = (
        await db.execute(
            select(TeamMember.id, User.email)
            .join(User, TeamMember.user_id == User.id)
            .where(
                TeamMember.display_name == notice.assignee_name,
                User.is_active.is_(True),
                User.email.is_not(None),
            )
        )
    ).first()
    if recipient is None:
        logger.info("No e-mail for %s; notification skipped", notice.assignee_name)
        return 0
    member_id, email = recipient
    segments = [(segment.role, segment.ends_on) for segment in notice.segments]
    if notice.timing is NoticeTiming.ahead:
        rendered = templates.rotation_ahead(
            starts_on=notice.starts_on, segments=segments, app=Brand.from_settings(settings)
        )
    else:
        switched = None
        mode = await db.scalar(select(CallForwardingSettings.mode).limit(1))
        primary = any(role is AssignmentRole.primary for role, _ in segments)
        if mode is ForwardingMode.live and primary:
            switched = await _number_switched_to(db, notice)
            if switched is None:
                return 0
        rendered = templates.rotation_same_day(
            starts_on=notice.starts_on,
            segments=segments,
            switch_url=settings.oncall_switch_url,
            app=Brand.from_settings(settings),
            switched=switched,
        )
    queued = await enqueue_notification(
        db,
        _message(
            email,
            rendered,
            {
                "event": "rotation_notice",
                "timing": notice.timing.value,
                "starts_on": notice.starts_on.isoformat(),
                "member": notice.assignee_name,
                "segments": [
                    {"role": role.value, "ends_on": ends_on.isoformat()}
                    for role, ends_on in segments
                ],
            },
        ),
        dedup_key=f"rotation:{notice.timing.value}:{notice.starts_on.isoformat()}:{member_id}",
    )
    return 0 if queued is None else 1


async def enqueue_duty_digest(db: AsyncSession, digest: DutyDigest) -> int:
    """Queue a working day's digest for every coordinator and admin, at most
    once per working day and account; answers how many were queued. None
    while e-mail is off: a digest is worth nothing after its day, and a
    queued one would wait for the day SMTP is configured."""
    settings = get_settings()
    if not settings.smtp_host:
        return 0
    rendered = templates.duty_digest(
        days=[(duties.day, duties.holders) for duties in digest.days],
        app=Brand.from_settings(settings),
    )
    sent_on = digest.sent_on.isoformat()
    context = {"event": "duty_digest", "day": sent_on}
    queued = 0
    for coordinator in await _active_coordinators(db):
        row = await enqueue_notification(
            db,
            _message(coordinator.email or "", rendered, context),
            dedup_key=f"digest:{sent_on}:{coordinator.id}",
        )
        queued += row is not None
    return queued
