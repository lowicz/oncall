"""Availability use cases against in-memory ports: no database, no HTTP."""

import uuid
from datetime import UTC, date, datetime, timedelta

import pytest

from oncall.domain.availability import errors
from oncall.domain.availability.models import (
    AvailabilityDeclaration,
    AvailabilityEntry,
    AvailabilityQuery,
    AvailabilityRangeReplacement,
    AvailabilityWithdrawal,
    MemberById,
    OwnMember,
)
from oncall.domain.availability.use_cases import (
    declare_availability,
    list_availability,
    replace_availability_range,
    withdraw_availability,
)
from oncall.domain.errors import NotATeamMember
from oncall.domain.team import Actor, AvailabilityPeriod
from oncall.domain.vocabulary import ONCALL_ROLES, AssignmentRole, AvailabilityKind, UserRole
from tests.domain.fakes import World, member

DAY = date(2030, 3, 13)
TODAY = DAY - timedelta(days=7)


@pytest.fixture
def world() -> World:
    world = World()
    world.anna = world.team.add(member("Anna"))
    world.coordinator = Actor(uuid.uuid4(), "Koordynatorka", UserRole.coordinator)
    return world


def own(world: World) -> Actor:
    return Actor(world.anna.user_id, "Anna", UserRole.member)


def declare(world: World, actor: Actor, target, kind=AvailabilityKind.prefer_not, **dates):
    starts_on = dates.get("starts_on", DAY)
    ends_on = dates.get("ends_on", DAY + timedelta(days=2))
    return declare_availability(
        AvailabilityDeclaration(actor, target, kind, starts_on, ends_on, note="urlop"),
        world.availability_writes,
        today=TODAY,
    )


def stored(world: World, kind: AvailabilityKind, starts_on: date, ends_on: date):
    return world.ledger.put(
        AvailabilityEntry(
            id=uuid.uuid4(),
            member_id=world.anna.id,
            kind=kind,
            starts_on=starts_on,
            ends_on=ends_on,
            note=None,
            created_at=datetime(2030, 1, 1, tzinfo=UTC),
            created_by_user_id=world.anna.user_id,
            created_by_name="Anna",
        )
    )


async def test_a_member_declares_their_own_availability(world) -> None:
    declared = await declare(world, own(world), OwnMember())

    assert declared.on_behalf is False
    assert declared.warning is None
    assert declared.entry.member_id == world.anna.id
    assert declared.entry.filed_for(world.anna) is None
    assert world.journal.events[0][1]["on_behalf"] is False


async def test_a_coordinator_files_for_a_member_and_is_named_on_the_entry(world) -> None:
    declared = await declare(world, world.coordinator, MemberById(world.anna.id))

    assert declared.on_behalf is True
    assert declared.entry.created_by_user_id == world.coordinator.user_id
    assert declared.entry.filed_for(world.anna) == "filer"


async def test_an_unknown_member_is_not_found(world) -> None:
    with pytest.raises(errors.TeamMemberNotFound):
        await declare(world, world.coordinator, MemberById(uuid.uuid4()))


async def test_an_account_without_a_member_has_no_availability(world) -> None:
    with pytest.raises(NotATeamMember):
        await declare(world, world.coordinator, OwnMember())


async def test_the_range_rules_hold_outside_http_too(world) -> None:
    with pytest.raises(errors.AvailabilityRangeReversed):
        await declare(world, own(world), OwnMember(), starts_on=DAY, ends_on=DAY - timedelta(1))
    with pytest.raises(errors.AvailabilityRangeTooLong):
        await declare(world, own(world), OwnMember(), ends_on=DAY + timedelta(days=367))


async def test_an_entry_wholly_in_the_past_is_refused(world) -> None:
    with pytest.raises(errors.AvailabilityInThePast):
        await declare(
            world,
            own(world),
            OwnMember(),
            starts_on=TODAY - timedelta(days=3),
            ends_on=TODAY - timedelta(days=1),
        )


async def test_a_coordinator_records_a_leave_after_the_fact_for_a_member(world) -> None:
    declared = await declare(
        world,
        world.coordinator,
        MemberById(world.anna.id),
        kind=AvailabilityKind.leave,
        starts_on=TODAY - timedelta(days=365),
        ends_on=TODAY - timedelta(days=364),
    )

    assert declared.on_behalf is True
    assert declared.entry.kind == AvailabilityKind.leave
    assert declared.entry.created_by_user_id == world.coordinator.user_id


async def test_a_coordinator_records_their_own_leave_after_the_fact(world) -> None:
    kasia = world.team.add(member("Kasia", user_id=world.coordinator.user_id))

    declared = await declare(
        world,
        world.coordinator,
        OwnMember(),
        kind=AvailabilityKind.leave,
        starts_on=TODAY - timedelta(days=3),
        ends_on=TODAY - timedelta(days=1),
    )

    assert declared.on_behalf is False
    assert declared.entry.member_id == kasia.id


@pytest.mark.parametrize(
    ("role", "kind"),
    [
        (UserRole.member, AvailabilityKind.leave),
        (UserRole.coordinator, AvailabilityKind.unavailable),
        (UserRole.admin, AvailabilityKind.prefer),
        (UserRole.member, None),
    ],
)
async def test_the_past_opens_only_for_a_leave_written_or_cleared_by_a_coordinator_or_an_admin(
    world, role, kind
) -> None:
    actor = Actor(world.anna.user_id, "Anna", role)

    with pytest.raises(errors.AvailabilityInThePast):
        await replace_availability_range(
            AvailabilityRangeReplacement(
                actor, OwnMember(), TODAY - timedelta(days=3), TODAY - timedelta(days=1), kind
            ),
            world.availability_writes,
            today=TODAY,
        )

    assert world.ledger.recorded is None


async def test_a_leave_after_the_fact_reaches_no_further_than_the_fairness_window(world) -> None:
    admin = Actor(uuid.uuid4(), "Admin", UserRole.admin)

    with pytest.raises(errors.PastLeaveTooOld) as refused:
        await declare(
            world,
            admin,
            MemberById(world.anna.id),
            kind=AvailabilityKind.leave,
            starts_on=TODAY - timedelta(days=366),
            ends_on=TODAY - timedelta(days=360),
        )

    assert str(refused.value) == "Urlop można dopisać albo usunąć najwyżej 12 miesięcy wstecz"
    assert world.ledger.recorded is None
    with pytest.raises(errors.PastLeaveTooOld):
        await clear(world, admin, TODAY - timedelta(days=366), TODAY - timedelta(days=360))
    # A range still running today reaches no further back either.
    with pytest.raises(errors.PastLeaveTooOld):
        await clear(world, admin, TODAY - timedelta(days=366), TODAY)
    with pytest.raises(errors.PastLeaveTooOld):
        await declare(
            world,
            admin,
            MemberById(world.anna.id),
            kind=AvailabilityKind.leave,
            starts_on=TODAY - timedelta(days=366),
            ends_on=TODAY,
        )


@pytest.mark.parametrize(
    ("role", "kind"),
    [
        (UserRole.member, AvailabilityKind.leave),
        (UserRole.member, AvailabilityKind.prefer),
        (UserRole.coordinator, AvailabilityKind.unavailable),
    ],
)
async def test_a_range_that_began_before_today_paints_over_no_day_that_has_passed(
    world, role, kind
) -> None:
    leave = stored(world, AvailabilityKind.leave, TODAY - timedelta(days=5), TODAY)

    with pytest.raises(errors.AvailabilityInThePast):
        await replace_availability_range(
            AvailabilityRangeReplacement(
                Actor(world.anna.user_id, "Anna", role),
                OwnMember(),
                TODAY - timedelta(days=5),
                TODAY + timedelta(days=1),
                kind,
            ),
            world.availability_writes,
            today=TODAY,
        )

    assert world.ledger.by_id == {leave.id: leave}
    assert world.journal.events == []


async def test_a_leave_running_since_before_today_is_a_coordinators_to_write(world) -> None:
    declared = await declare(
        world,
        world.coordinator,
        MemberById(world.anna.id),
        kind=AvailabilityKind.leave,
        starts_on=TODAY - timedelta(days=2),
        ends_on=TODAY + timedelta(days=2),
    )

    assert declared.entry.starts_on == TODAY - timedelta(days=2)
    assert world.journal.events[0][1]["after_the_fact"] is True


def clear(world: World, actor: Actor, starts_on: date, ends_on: date):
    return replace_availability_range(
        AvailabilityRangeReplacement(actor, MemberById(world.anna.id), starts_on, ends_on, None),
        world.availability_writes,
        today=TODAY,
    )


def kept(world: World) -> list[tuple[AvailabilityKind, date, date]]:
    return sorted(
        (entry.kind, entry.starts_on, entry.ends_on) for entry in world.ledger.by_id.values()
    )


async def test_a_coordinator_clears_a_leave_on_days_that_have_passed(world) -> None:
    stored(world, AvailabilityKind.leave, TODAY - timedelta(days=9), TODAY - timedelta(days=5))

    await clear(world, world.coordinator, TODAY - timedelta(days=7), TODAY - timedelta(days=6))

    assert kept(world) == [
        (AvailabilityKind.leave, TODAY - timedelta(days=9), TODAY - timedelta(days=8)),
        (AvailabilityKind.leave, TODAY - timedelta(days=5), TODAY - timedelta(days=5)),
    ]
    [(event, withdrawn)] = world.journal.events
    assert event == "withdrawn"
    assert (withdrawn["entry"].starts_on, withdrawn["entry"].ends_on) == (
        TODAY - timedelta(days=7),
        TODAY - timedelta(days=6),
    )


async def test_clearing_reaches_into_the_past_for_a_leave_only(world) -> None:
    """One stroke from last week to next week over a leave, a "nie mogę" that
    began before today and one that is wholly over."""
    over = stored(world, AvailabilityKind.prefer, TODAY - timedelta(days=9), TODAY - timedelta(8))
    stored(world, AvailabilityKind.leave, TODAY - timedelta(days=7), TODAY - timedelta(days=5))
    stored(world, AvailabilityKind.unavailable, TODAY - timedelta(days=2), TODAY + timedelta(3))

    await clear(world, world.coordinator, TODAY - timedelta(days=9), TODAY + timedelta(days=7))

    assert kept(world) == [
        (AvailabilityKind.prefer, TODAY - timedelta(days=9), TODAY - timedelta(days=8)),
        (AvailabilityKind.unavailable, TODAY - timedelta(days=2), TODAY - timedelta(days=1)),
    ]
    # The entry that is wholly over was not touched at all.
    assert world.ledger.by_id[over.id] == over
    assert world.journal.names == ["withdrawn", "withdrawn"]


async def test_a_member_clears_no_day_that_has_passed_not_even_of_a_leave(world) -> None:
    stored(world, AvailabilityKind.leave, TODAY - timedelta(days=3), TODAY + timedelta(days=3))

    await clear(world, own(world), TODAY - timedelta(days=3), TODAY + timedelta(days=1))

    assert kept(world) == [
        (AvailabilityKind.leave, TODAY - timedelta(days=3), TODAY - timedelta(days=1)),
        (AvailabilityKind.leave, TODAY + timedelta(days=2), TODAY + timedelta(days=3)),
    ]


async def test_a_leave_is_refused_on_a_passed_day_with_a_served_duty(world) -> None:
    served = TODAY - timedelta(days=14)
    world.roster.assign(served, AssignmentRole.late_shift, world.anna)
    world.roster.assign(served, AssignmentRole.secondary, world.anna)
    world.roster.assign(served + timedelta(days=1), AssignmentRole.primary, world.anna)
    world.roster.assign(served - timedelta(days=1), AssignmentRole.primary, "Bartek")

    with pytest.raises(errors.LeaveOnServedDuty) as refused:
        await declare(
            world,
            world.coordinator,
            MemberById(world.anna.id),
            kind=AvailabilityKind.leave,
            starts_on=served - timedelta(days=1),
            ends_on=TODAY + timedelta(days=1),
        )

    assert str(refused.value) == (
        f"{served:%d-%m-%Y}: w tym dniu jest odbyty dyżur (SECONDARY, 11–19). "
        "Urlopu nie da się tu dopisać. Najpierw popraw obsadę tego dnia w grafiku."
    )
    assert world.ledger.recorded is None
    assert world.journal.events == []


async def test_a_served_duty_is_not_a_collision_to_announce(world) -> None:
    world.roster.assign(TODAY - timedelta(days=1), AssignmentRole.primary, world.anna)
    world.roster.assign(TODAY, AssignmentRole.secondary, world.anna)

    declared = await declare(
        world,
        own(world),
        OwnMember(),
        kind=AvailabilityKind.unavailable,
        starts_on=TODAY,
        ends_on=TODAY,
    )

    assert [duty.slot for duty in declared.duty_conflicts] == [(TODAY, AssignmentRole.secondary)]
    assert world.journal.events[0][1]["duty_conflicts"] == list(declared.duty_conflicts)


async def test_a_leave_after_the_fact_on_days_without_a_duty_announces_no_collision(world) -> None:
    world.roster.assign(TODAY - timedelta(days=5), AssignmentRole.primary, "Bartek")

    declared = await declare(
        world,
        world.coordinator,
        MemberById(world.anna.id),
        kind=AvailabilityKind.leave,
        starts_on=TODAY - timedelta(days=6),
        ends_on=TODAY - timedelta(days=4),
    )

    assert declared.duty_conflicts == ()
    assert declared.warning is None


async def test_an_identical_entry_and_an_overlapping_one_are_told_apart(world) -> None:
    stored(world, AvailabilityKind.prefer_not, DAY, DAY + timedelta(days=2))

    with pytest.raises(errors.AvailabilityAlreadyExists):
        await declare(world, own(world), OwnMember())
    with pytest.raises(errors.AvailabilityOverlaps):
        await declare(world, own(world), OwnMember(), kind=AvailabilityKind.unavailable)

    assert world.ledger.recorded is None


async def test_a_hard_unavailability_over_a_duty_warns_and_names_the_duties(world) -> None:
    world.roster.assign(DAY + timedelta(days=1), AssignmentRole.primary, world.anna)

    own_entry = await declare(world, own(world), OwnMember(), kind=AvailabilityKind.unavailable)
    assert own_entry.warning.startswith("Masz w tym czasie dyżur.")
    assert [duty.slot for duty in own_entry.duty_conflicts] == [
        (DAY + timedelta(days=1), AssignmentRole.primary)
    ]

    later = DAY + timedelta(days=1)
    world.ledger.by_id.clear()
    on_behalf = await declare(
        world,
        world.coordinator,
        MemberById(world.anna.id),
        kind=AvailabilityKind.unavailable,
        starts_on=later,
        ends_on=later,
    )
    assert on_behalf.warning.startswith("Anna ma w tym czasie dyżur.")


async def test_a_soft_preference_never_looks_for_duty_conflicts(world) -> None:
    world.roster.assign(DAY, AssignmentRole.primary, world.anna)
    declared = await declare(world, own(world), OwnMember(), kind=AvailabilityKind.prefer)
    assert declared.duty_conflicts == ()
    assert declared.warning is None


async def test_replacing_a_range_cuts_existing_entries_and_paints_once(world) -> None:
    original = stored(
        world,
        AvailabilityKind.prefer,
        DAY - timedelta(days=2),
        DAY + timedelta(days=2),
    )

    result = await replace_availability_range(
        AvailabilityRangeReplacement(
            actor=own(world),
            member=OwnMember(),
            starts_on=DAY,
            ends_on=DAY,
            kind=AvailabilityKind.unavailable,
            note="urlop",
        ),
        world.availability_writes,
        today=TODAY,
    )

    assert world.ledger.removed == [original.id]
    assert [
        (entry.kind, entry.starts_on, entry.ends_on, entry.note)
        for entry in sorted(world.ledger.by_id.values(), key=lambda entry: entry.starts_on)
    ] == [
        (AvailabilityKind.prefer, DAY - timedelta(days=2), DAY - timedelta(days=1), None),
        (AvailabilityKind.unavailable, DAY, DAY, "urlop"),
        (AvailabilityKind.prefer, DAY + timedelta(days=1), DAY + timedelta(days=2), None),
    ]
    assert result is not None
    assert result.entry.kind == AvailabilityKind.unavailable
    assert world.journal.names == ["withdrawn", "declared"]


async def test_clearing_a_range_can_leave_no_painted_entry(world) -> None:
    original = stored(world, AvailabilityKind.prefer_not, DAY, DAY)

    result = await replace_availability_range(
        AvailabilityRangeReplacement(own(world), OwnMember(), DAY, DAY, None),
        world.availability_writes,
        today=TODAY,
    )

    assert result is None
    assert world.ledger.removed == [original.id]
    assert world.ledger.by_id == {}


async def test_replacing_a_range_keeps_an_elapsed_piece_and_its_author(world) -> None:
    original = stored(world, AvailabilityKind.unavailable, TODAY - timedelta(days=37), DAY)

    await replace_availability_range(
        AvailabilityRangeReplacement(
            world.coordinator,
            MemberById(world.anna.id),
            TODAY,
            TODAY,
            AvailabilityKind.prefer,
        ),
        world.availability_writes,
        today=TODAY,
    )

    assert [
        (entry.kind, entry.starts_on, entry.ends_on, entry.created_by_user_id)
        for entry in sorted(world.ledger.by_id.values(), key=lambda entry: entry.starts_on)
    ] == [
        (
            AvailabilityKind.unavailable,
            TODAY - timedelta(days=37),
            TODAY - timedelta(days=1),
            original.created_by_user_id,
        ),
        (AvailabilityKind.prefer, TODAY, TODAY, world.coordinator.user_id),
        (AvailabilityKind.unavailable, TODAY + timedelta(days=1), DAY, original.created_by_user_id),
    ]
    # A piece is still the entry it was cut from: it was not written just now.
    assert [
        entry.created_at == original.created_at
        for entry in sorted(world.ledger.by_id.values(), key=lambda entry: entry.starts_on)
    ] == [True, False, True]
    assert world.journal.names == ["withdrawn", "declared"]


async def test_replacing_an_invalid_range_changes_nothing(world) -> None:
    original = stored(world, AvailabilityKind.prefer, DAY, DAY)

    with pytest.raises(errors.AvailabilityRangeReversed):
        await replace_availability_range(
            AvailabilityRangeReplacement(own(world), OwnMember(), DAY, DAY - timedelta(1), None),
            world.availability_writes,
            today=TODAY,
        )

    assert world.ledger.by_id == {original.id: original}
    assert world.journal.events == []


async def test_withdrawing_removes_only_the_members_own_entry(world) -> None:
    entry = stored(world, AvailabilityKind.prefer, DAY, DAY)
    other = world.team.add(member("Bartek"))

    with pytest.raises(errors.AvailabilityEntryNotFound):
        await withdraw_availability(
            AvailabilityWithdrawal(world.coordinator, MemberById(other.id), entry.id),
            world.availability_writes,
            today=TODAY,
        )
    await withdraw_availability(
        AvailabilityWithdrawal(world.coordinator, MemberById(world.anna.id), entry.id),
        world.availability_writes,
        today=TODAY,
    )

    assert world.ledger.removed == [entry.id]
    assert world.journal.events[-1][0] == "withdrawn"
    assert world.journal.events[-1][1]["on_behalf"] is True


async def test_listing_resolves_whose_entries_are_read(world) -> None:
    stored(world, AvailabilityKind.prefer, DAY, DAY)
    result = await list_availability(
        AvailabilityQuery(own(world), OwnMember()), world.availability_reads
    )
    assert result.member == world.anna
    assert len(result.entries) == 1


def leave_of(name: str, starts_on: date, ends_on: date, kind=AvailabilityKind.leave):
    return member(name, availability=[AvailabilityPeriod(kind, starts_on, ends_on)])


def notes(declared) -> list[tuple]:
    return [
        (
            note.staffing.service_date,
            note.staffing.roles,
            note.staffing.available,
            note.staffing.needed,
            note.scheduled,
            note.also_on_leave,
        )
        for note in declared.staffing
    ]


async def test_a_leave_that_leaves_no_reserve_is_told_to_whoever_saved_it(world) -> None:
    """Anna and Marek away: Ola and Piotr are the pair, with nobody to spare."""
    world.team.add(leave_of("Marek", DAY, DAY + timedelta(days=1)))
    ola = world.team.add(member("Ola"))
    world.team.add(member("Piotr"))
    # A schedule covers the first day only; the second is the generator's still.
    world.roster.assign(DAY, AssignmentRole.primary, ola)

    declared = await declare(world, own(world), OwnMember(), AvailabilityKind.leave)

    # On the third day Marek is back and three people are left.
    assert notes(declared) == [
        (DAY, ONCALL_ROLES, 2, 2, True, ("Marek",)),
        (DAY + timedelta(days=1), ONCALL_ROLES, 2, 2, False, ("Marek",)),
    ]
    assert declared.warning is None


async def test_a_colleague_who_is_unavailable_is_counted_but_not_named(world) -> None:
    world.team.add(leave_of("Marek", DAY, DAY, AvailabilityKind.unavailable))
    world.team.add(member("Ola"))

    declared = await declare(
        world, world.coordinator, MemberById(world.anna.id), AvailabilityKind.unavailable
    )

    assert notes(declared)[:2] == [
        (DAY, ONCALL_ROLES, 1, 2, False, ()),
        (DAY, (AssignmentRole.late_shift,), 1, 1, False, ()),
    ]


async def test_a_wish_leaves_everyone_available(world) -> None:
    world.team.add(leave_of("Marek", DAY, DAY))

    declared = await declare(world, own(world), OwnMember(), AvailabilityKind.prefer_not)

    assert declared.staffing == ()


async def test_days_that_have_passed_are_not_counted(world) -> None:
    world.team.add(leave_of("Marek", TODAY - timedelta(days=2), TODAY))

    declared = await declare(
        world,
        world.coordinator,
        MemberById(world.anna.id),
        AvailabilityKind.leave,
        starts_on=TODAY - timedelta(days=2),
        ends_on=TODAY,
    )

    assert {note.staffing.service_date for note in declared.staffing} == {TODAY}


async def test_a_role_the_member_cannot_take_is_not_theirs_to_hear_about(world) -> None:
    """Zofia only works the 11-19: the pair is short without her doing."""
    zofia = world.team.add(member("Zofia", roles=[AssignmentRole.late_shift]))
    world.team.add(leave_of("Marek", DAY, DAY))

    declared = await declare(
        world,
        Actor(zofia.user_id, "Zofia", UserRole.member),
        OwnMember(),
        AvailabilityKind.leave,
        ends_on=DAY,
    )

    assert notes(declared) == [(DAY, (AssignmentRole.late_shift,), 1, 1, False, ("Marek",))]
