import uuid
from collections.abc import Callable
from dataclasses import replace
from datetime import date, timedelta

from oncall.domain.availability.errors import (
    AvailabilityAlreadyExists,
    AvailabilityEntryNotFound,
    AvailabilityInThePast,
    AvailabilityOverlaps,
    AvailabilityRangeReversed,
    AvailabilityRangeTooLong,
    AvailabilityUndoNotFound,
    LeaveOnServedDuty,
    PastLeaveTooOld,
    TeamMemberNotFound,
)
from oncall.domain.availability.models import (
    MAX_ENTRY_DAYS,
    AvailabilityDeclaration,
    AvailabilityDeclared,
    AvailabilityEntry,
    AvailabilityQuery,
    AvailabilityRangeReplacement,
    AvailabilityRangeUndo,
    AvailabilityWithdrawal,
    MemberAvailability,
    MemberById,
    MemberRef,
    NewAvailabilityEntry,
    RangeSnapshot,
    StaffingNote,
)
from oncall.domain.availability.ports import AvailabilityReadPorts, AvailabilityWritePorts
from oncall.domain.clock import business_today
from oncall.domain.errors import NotATeamMember
from oncall.domain.ports import TeamDirectory
from oncall.domain.staffing import staffing_without_reserve
from oncall.domain.team import Actor, AvailabilityPeriod, Member
from oncall.domain.vocabulary import AssignmentRole, AvailabilityKind
from oncall.fairness import window
from oncall.i18n import translate


async def _resolve(ref: MemberRef, actor: Actor, team: TeamDirectory) -> Member:
    if isinstance(ref, MemberById):
        member = await team.member(ref.member_id)
        if member is None:
            raise TeamMemberNotFound()
        return member
    member = await team.member_for_account(actor.user_id)
    if member is None:
        raise NotATeamMember()
    return member


async def list_availability(
    query: AvailabilityQuery, ports: AvailabilityReadPorts
) -> MemberAvailability:
    member = await _resolve(query.member, query.actor, ports.team)
    entries = await ports.ledger.entries(member.id, query.starts_on, query.ends_on)
    return MemberAvailability(member=member, entries=tuple(entries))


def _refuse_closed_days(
    starts_on: date, today: date, *, kind: AvailabilityKind | None, actor: Actor
) -> None:
    """Days that have passed are closed, with one exception: a coordinator or
    an admin may record a leave after the fact or clear one (no kind), for
    anyone, as far back as the fairness window whose expected share it
    changes."""
    if starts_on >= today:
        return
    if kind not in (AvailabilityKind.leave, None) or not actor.coordinates:
        raise AvailabilityInThePast()
    if starts_on < window(today)[0]:
        raise PastLeaveTooOld()


def _validate_range(
    starts_on: date, ends_on: date, today: date, *, kind: AvailabilityKind | None, actor: Actor
) -> None:
    if ends_on < starts_on:
        raise AvailabilityRangeReversed()
    if (ends_on - starts_on).days > MAX_ENTRY_DAYS:
        raise AvailabilityRangeTooLong()
    # A member's clearing that still reaches today begins there.
    clears_ahead = kind is None and ends_on >= today and not actor.coordinates
    if not clears_ahead:
        _refuse_closed_days(starts_on, today, kind=kind, actor=actor)


async def _staffing_notes(
    member: Member,
    entry: NewAvailabilityEntry,
    today: date,
    scheduled: set[date],
    team: TeamDirectory,
) -> tuple[StaffingNote, ...]:
    """The days from today on which the new entry is one of those that leave
    a role with no reserve."""
    absent = replace(
        member, availability=(AvailabilityPeriod(entry.kind, entry.starts_on, entry.ends_on),)
    )
    colleagues = await team.colleagues_of(member.id)
    return tuple(
        StaffingNote(
            staffing=row,
            scheduled=row.service_date in scheduled,
            also_on_leave=tuple(
                person.display_name
                for person in row.away
                if person != absent
                and any(
                    item.kind == AvailabilityKind.leave
                    and item.starts_on <= row.service_date <= item.ends_on
                    for item in person.availability
                )
            ),
        )
        for row in staffing_without_reserve(
            [absent, *colleagues], max(entry.starts_on, today), entry.ends_on
        )
        if absent in row.away
    )


async def declare_availability(
    declaration: AvailabilityDeclaration,
    ports: AvailabilityWritePorts,
    *,
    today: date | None = None,
    undo_id: uuid.UUID | None = None,
) -> AvailabilityDeclared:
    """One write path for a member's own entry and a coordinator's entry on
    their behalf, so the rules cannot drift between the two."""
    today = today or business_today()
    _validate_range(
        declaration.starts_on,
        declaration.ends_on,
        today,
        kind=declaration.kind,
        actor=declaration.actor,
    )
    member = await _resolve(declaration.member, declaration.actor, ports.team)
    on_behalf = member.user_id != declaration.actor.user_id
    overlapping_entries = await ports.ledger.overlapping_entries(
        member.id, declaration.starts_on, declaration.ends_on
    )
    if overlapping_entries:
        overlapping = overlapping_entries[0]
        if (
            overlapping.kind == declaration.kind
            and overlapping.starts_on == declaration.starts_on
            and overlapping.ends_on == declaration.ends_on
        ):
            raise AvailabilityAlreadyExists()
        raise AvailabilityOverlaps()
    # A duty on a day that has passed was served: nobody can take it over any
    # more, so it is never a collision to announce, and a leave is refused there.
    duty_conflicts = []
    scheduled: set[date] = set()
    if declaration.kind.blocks_duty:
        duties = await ports.roster.duties_in_force(declaration.starts_on, declaration.ends_on)
        scheduled = {duty.service_date for duty in duties.values()}
        held = [duty for duty in duties.values() if duty.held_by(member.id, member.display_name)]
        served = {duty.slot for duty in held if duty.service_date < today}
        if served and declaration.kind == AvailabilityKind.leave:
            first_day = min(day for day, _ in served)
            raise LeaveOnServedDuty(
                first_day, [role for role in AssignmentRole if (first_day, role) in served]
            )
        duty_conflicts = [duty for duty in held if duty.service_date >= today]
    new_entry = NewAvailabilityEntry(
        member_id=member.id,
        created_by_user_id=declaration.actor.user_id,
        kind=declaration.kind,
        starts_on=declaration.starts_on,
        ends_on=declaration.ends_on,
        note=declaration.note,
    )
    await ports.ledger.record(new_entry)
    await ports.journal.declared(
        member=member,
        entry=new_entry,
        on_behalf=on_behalf,
        duty_conflicts=duty_conflicts,
        after_the_fact=(
            declaration.kind == AvailabilityKind.leave and declaration.starts_on < today
        ),
        undo_id=undo_id,
    )
    warning: str | None = None
    if duty_conflicts:
        warning = (
            translate("availability.on_duty_warning_on_behalf", name=member.display_name)
            if on_behalf
            else translate("availability.on_duty_warning")
        )
    return AvailabilityDeclared(
        entry=await ports.ledger.recorded_entry(),
        member=member,
        on_behalf=on_behalf,
        duty_conflicts=tuple(duty_conflicts),
        warning=warning,
        staffing=(
            await _staffing_notes(member, new_entry, today, scheduled, ports.team)
            if declaration.kind.blocks_duty
            else ()
        ),
    )


def _inside(entry: AvailabilityEntry, starts_on: date, ends_on: date) -> NewAvailabilityEntry:
    """The part of the entry within the range, with its author, its note and
    the moment it was written: cutting an entry never makes what is left of
    it look written later."""
    return NewAvailabilityEntry(
        member_id=entry.member_id,
        created_by_user_id=entry.created_by_user_id,
        kind=entry.kind,
        starts_on=max(entry.starts_on, starts_on),
        ends_on=min(entry.ends_on, ends_on),
        note=entry.note,
        created_at=entry.created_at,
    )


async def _cut_range(
    member: Member,
    starts_on: date,
    ends_on: date,
    *,
    on_behalf: bool,
    ports: AvailabilityWritePorts,
    kept_before: Callable[[AvailabilityKind], date] = lambda kind: date.min,
    unchanged: frozenset[NewAvailabilityEntry] = frozenset(),
) -> list[NewAvailabilityEntry]:
    """Remove the range's days from the member's entries and answer with what
    the range held, each entry parted where its cut begins. An entry keeps
    its days before `kept_before` of its kind, and one whose part within the
    range is among `unchanged` is left alone. The pieces kept, elapsed ones
    included, are the days that did not change: they keep their author and
    note and are not announced again."""
    held: list[NewAvailabilityEntry] = []
    for entry in await ports.ledger.overlapping_entries(member.id, starts_on, ends_on):
        within = _inside(entry, starts_on, ends_on)
        cut_from = max(within.starts_on, kept_before(entry.kind))
        if cut_from > within.ends_on or within in unchanged:
            held.append(within)
            continue
        if within.starts_on < cut_from:
            held.append(replace(within, ends_on=cut_from - timedelta(days=1)))
        held.append(replace(within, starts_on=cut_from))
        withdrawn_days = replace(entry, starts_on=cut_from, ends_on=within.ends_on)
        await ports.journal.withdrawn(member=member, entry=withdrawn_days, on_behalf=on_behalf)
        await ports.ledger.remove(entry.id)
        pieces = (
            (entry.starts_on, cut_from - timedelta(days=1)),
            (ends_on + timedelta(days=1), entry.ends_on),
        )
        for piece_starts_on, piece_ends_on in pieces:
            if piece_starts_on <= piece_ends_on:
                await ports.ledger.record(_inside(entry, piece_starts_on, piece_ends_on))
    return held


async def replace_availability_range(
    replacement: AvailabilityRangeReplacement,
    ports: AvailabilityWritePorts,
    *,
    today: date | None = None,
) -> AvailabilityDeclared | None:
    """Replace one date range as a single unit-of-work operation.

    Existing entries are cut around the range, then an optional new entry is
    painted into it and returned. A stroke with an `undo_id` keeps what the
    range held, for `undo_availability_range`. The HTTP unit of work commits
    every staged withdrawal and declaration together, or rolls all of them
    back on any failure.
    """
    today = today or business_today()
    _validate_range(
        replacement.starts_on,
        replacement.ends_on,
        today,
        kind=replacement.kind,
        actor=replacement.actor,
    )
    member = await _resolve(replacement.member, replacement.actor, ports.team)
    on_behalf = member.user_id != replacement.actor.user_id

    def cleared_from(kind: AvailabilityKind) -> date:
        """A painted kind replaces whatever its range covers, which is open
        to it as a whole. Clearing reaches into the days that have passed
        only for a leave, and only for a coordinator or an admin."""
        past_leave = kind == AvailabilityKind.leave and replacement.actor.coordinates
        return date.min if replacement.kind is not None or past_leave else today

    held = await _cut_range(
        member,
        replacement.starts_on,
        replacement.ends_on,
        on_behalf=on_behalf,
        ports=ports,
        kept_before=cleared_from,
    )
    if replacement.undo_id is not None:
        await ports.snapshots.keep(
            RangeSnapshot(
                id=replacement.undo_id,
                member_id=member.id,
                actor_user_id=replacement.actor.user_id,
                starts_on=replacement.starts_on,
                ends_on=replacement.ends_on,
                entries=tuple(held),
            )
        )
    if replacement.kind is None:
        return None
    return await declare_availability(
        AvailabilityDeclaration(
            actor=replacement.actor,
            member=replacement.member,
            kind=replacement.kind,
            starts_on=replacement.starts_on,
            ends_on=replacement.ends_on,
            note=replacement.note,
        ),
        ports,
        today=today,
        undo_id=replacement.undo_id,
    )


async def undo_availability_range(
    undo: AvailabilityRangeUndo,
    ports: AvailabilityWritePorts,
    *,
    today: date | None = None,
) -> None:
    """Put a stroke's range back as it was, in one unit of work: whatever the
    range holds now that it did not hold before is cut out and the entries it
    lost return with their own author and reason. What the stroke left in
    place and the days outside the range stay as they are, and the stroke's
    e-mails still waiting are withdrawn. A member's Undo changes no day that
    has passed since."""
    today = today or business_today()
    member = await _resolve(undo.member, undo.actor, ports.team)
    on_behalf = member.user_id != undo.actor.user_id
    snapshot = await ports.snapshots.take(undo.undo_id, member.id, undo.actor.user_id)
    if snapshot is None:
        raise AvailabilityUndoNotFound()
    before = frozenset(snapshot.entries)
    held = await _cut_range(
        member,
        snapshot.starts_on,
        snapshot.ends_on,
        on_behalf=on_behalf,
        ports=ports,
        unchanged=before,
    )
    if not undo.actor.coordinates and any(
        entry.starts_on < today for entry in before.symmetric_difference(held)
    ):
        raise AvailabilityUndoNotFound()
    for entry in snapshot.entries:
        if entry in held:
            continue
        await ports.ledger.record(entry)
        await ports.journal.restored(member=member, entry=entry, on_behalf=on_behalf)
    await ports.journal.undone(undo.undo_id)


async def withdraw_availability(
    withdrawal: AvailabilityWithdrawal,
    ports: AvailabilityWritePorts,
    *,
    today: date | None = None,
) -> None:
    member = await _resolve(withdrawal.member, withdrawal.actor, ports.team)
    entry = await ports.ledger.entry_to_withdraw(member.id, withdrawal.entry_id)
    if entry is None:
        raise AvailabilityEntryNotFound()
    _refuse_closed_days(
        entry.starts_on, today or business_today(), kind=entry.kind, actor=withdrawal.actor
    )
    await ports.journal.withdrawn(
        member=member,
        entry=entry,
        on_behalf=member.user_id != withdrawal.actor.user_id,
    )
    await ports.ledger.remove(entry.id)
