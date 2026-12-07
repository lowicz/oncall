"""Leave is a fourth kind of availability entry.

It keeps a person off duty exactly as `unavailable` does, in the generator,
in corrections, swaps and the fairness formula, and stays its own entry
wherever the team reads it: the audit, the collision e-mail and the strip that
names today's holders.
"""

import uuid
from datetime import date, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from oncall.domain.clock import business_today
from oncall.domain.scheduling.solver import DateRange, PreferenceRange
from oncall.domain.team import AvailabilityPeriod, Member
from oncall.domain.vocabulary import BLOCKING_KINDS, AssignmentRole, AvailabilityKind, UserRole
from oncall.fairness_data import load_inputs
from oncall.infrastructure.sqlalchemy.audit_model import AuditEvent
from oncall.infrastructure.sqlalchemy.availability_model import Availability
from oncall.infrastructure.sqlalchemy.notification_models import NotificationOutbox
from oncall.infrastructure.sqlalchemy.scheduling_team import SqlAlchemySchedulingTeam
from oncall.scheduler import GeneratedAssignment, SolverMember, _hard_unavailability_conflict
from tests.conftest import create_member, create_published_schedule, create_user, login
from tests.frozen_clock import FrozenClock

DAY = date(2030, 6, 3)


@pytest.mark.parametrize(
    ("kind", "blocks"),
    [
        (AvailabilityKind.unavailable, True),
        (AvailabilityKind.leave, True),
        (AvailabilityKind.prefer_not, False),
        (AvailabilityKind.prefer, False),
    ],
)
def test_leave_and_unavailable_are_the_two_kinds_that_block_a_duty(
    kind: AvailabilityKind, blocks: bool
) -> None:
    assert kind.blocks_duty is blocks
    assert (kind in BLOCKING_KINDS) is blocks


def _member(*periods: AvailabilityPeriod) -> Member:
    return Member(
        id=uuid.uuid4(),
        display_name="Anna",
        user_id=None,
        active_from=date(2029, 1, 1),
        active_until=None,
        availability=periods,
    )


def test_a_person_on_leave_cannot_be_given_a_duty_and_is_no_soft_preference() -> None:
    """Corrections, swaps, drafts and publication all ask the member this."""
    anna = _member(AvailabilityPeriod(AvailabilityKind.leave, DAY, DAY + timedelta(days=4)))

    assert anna.is_unavailable(DAY)
    assert anna.is_unavailable(DAY + timedelta(days=4))
    assert not anna.is_unavailable(DAY + timedelta(days=5))
    assert anna.soft_preference(DAY) is None


def _solver_member(*preferences: PreferenceRange) -> SolverMember:
    active = DateRange(date(2029, 1, 1), None)
    return SolverMember(
        name="Anna",
        active=active,
        eligibility={role: (active,) for role in AssignmentRole},
        preferences=preferences,
    )


def test_the_solver_reads_leave_as_the_one_hard_rule() -> None:
    anna = _solver_member(
        PreferenceRange(DAY, DAY, AvailabilityKind.leave),
        PreferenceRange(DAY, DAY, AvailabilityKind.prefer),
        PreferenceRange(DAY + timedelta(days=1), DAY + timedelta(days=1), AvailabilityKind.prefer),
    )

    assert anna.preference(DAY) == AvailabilityKind.unavailable
    assert anna.preference(DAY + timedelta(days=1)) == AvailabilityKind.prefer
    assert anna.preference(DAY + timedelta(days=2)) is None


def test_a_generated_duty_on_a_leave_day_is_caught_like_one_on_an_unavailable_day() -> None:
    anna = _solver_member(PreferenceRange(DAY, DAY, AvailabilityKind.leave))

    message = _hard_unavailability_conflict(
        [GeneratedAssignment(DAY, AssignmentRole.primary, "Anna")], [anna]
    )

    assert message is not None
    assert "Anna" in message


async def test_leave_lowers_the_expected_share_like_unavailability(db: AsyncSession) -> None:
    user = await create_user(db, "anna", display_name="Anna")
    anna = await create_member(db, user, display_name="Anna", active_from=date(2029, 1, 1))
    db.add_all(
        [
            Availability(
                member_id=anna.id,
                kind=AvailabilityKind.leave,
                starts_on=date(2030, 6, 3),
                ends_on=date(2030, 6, 7),
            ),
            Availability(
                member_id=anna.id,
                kind=AvailabilityKind.unavailable,
                starts_on=date(2030, 6, 17),
                ends_on=date(2030, 6, 17),
            ),
            Availability(
                member_id=anna.id,
                kind=AvailabilityKind.prefer_not,
                starts_on=date(2030, 7, 1),
                ends_on=date(2030, 7, 2),
            ),
        ]
    )
    await db.commit()
    blocking = [(date(2030, 6, 3), date(2030, 6, 7)), (date(2030, 6, 17), date(2030, 6, 17))]

    (reported,), _duties, _holidays = await load_inputs(db, date(2030, 1, 1), date(2030, 12, 31))
    (planned,) = await SqlAlchemySchedulingTeam(db).active_between(
        date(2030, 1, 1), date(2030, 12, 31)
    )

    assert reported.unavailable_periods == blocking
    assert sorted(planned.unavailable_periods) == blocking


async def _beata_on_duty(db: AsyncSession) -> uuid.UUID:
    """Beata holds PRIMARY for four days from today; her member id is returned."""
    beata = await create_user(db, "beata", display_name="Beata Lis", email="beata@example.com")
    member = await create_member(db, beata, display_name="Beata Lis")
    adam = await create_user(db, "adam", display_name="Adam Nowicki")
    await create_member(db, adam, display_name="Adam Nowicki")
    await create_user(
        db,
        "koord",
        role=UserRole.coordinator,
        display_name="Ewa Koordynator",
        email="ewa@example.com",
    )
    await create_published_schedule(
        db,
        starts_on=business_today(),
        days=4,
        primary=["Beata Lis"],
        secondary=["Adam Nowicki"],
    )
    return member.id


def _day(offset: int) -> str:
    return (business_today() + timedelta(days=offset)).isoformat()


@pytest.mark.parametrize(
    ("kind", "subject", "summary"),
    [
        ("leave", "Urlop koliduje z dyżurem: Beata Lis", "Beata Lis: urlop"),
        ("unavailable", "Niedostępność koliduje z dyżurem: Beata Lis", "Beata Lis: nie mogę"),
    ],
)
async def test_an_entry_that_blocks_duty_on_a_duty_day_is_saved_warned_about_and_named(
    client: AsyncClient, db: AsyncSession, kind: str, subject: str, summary: str
) -> None:
    await _beata_on_duty(db)
    await login(client, "beata")

    response = await client.put(
        "/api/v1/availability/me/range",
        json={"kind": kind, "starts_on": _day(1), "ends_on": _day(2), "undo_id": None},
    )

    assert response.status_code == 200, response.text
    # The entry is recorded and the duty stays: leave is a fact, not a request.
    (entry,) = (await db.scalars(select(Availability))).all()
    assert entry.kind.value == kind
    (audit,) = (
        await db.scalars(select(AuditEvent).where(AuditEvent.action == "availability.created"))
    ).all()
    assert audit.details["kind"] == kind
    assert audit.summary.startswith(summary)
    (mail,) = (await db.scalars(select(NotificationOutbox))).all()
    assert mail.recipient == "ewa@example.com"
    assert mail.subject == subject
    assert ("wpisał(a) urlop" in mail.body) is (kind == "leave")


async def _paint(client: AsyncClient, kind: str, first: int, last: int) -> None:
    response = await client.put(
        "/api/v1/availability/me/range",
        json={"kind": kind, "starts_on": _day(first), "ends_on": _day(last), "undo_id": None},
    )
    assert response.status_code == 200, response.text


async def _conflict_mails(db: AsyncSession) -> list[NotificationOutbox]:
    rows = (await db.scalars(select(NotificationOutbox))).all()
    return [row for row in rows if "koliduje z dyżurem" in row.subject]


async def test_a_wider_leave_mails_the_later_duty_and_an_identical_one_stays_silent(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _beata_on_duty(db)
    await login(client, "beata")

    await _paint(client, "leave", 1, 2)
    await _paint(client, "leave", 1, 2)
    (first,) = await _conflict_mails(db)
    await _paint(client, "leave", 1, 3)

    (wider,) = [row for row in await _conflict_mails(db) if row.id != first.id]
    later = (business_today() + timedelta(days=3)).strftime("%d-%m-%Y")
    assert later in wider.body
    assert later not in first.body


async def test_unavailable_days_repainted_as_leave_are_mailed_as_leave(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _beata_on_duty(db)
    await login(client, "beata")

    await _paint(client, "unavailable", 1, 2)
    await _paint(client, "leave", 1, 2)

    assert sorted(row.subject for row in await _conflict_mails(db)) == [
        "Niedostępność koliduje z dyżurem: Beata Lis",
        "Urlop koliduje z dyżurem: Beata Lis",
    ]


async def test_a_soft_entry_on_a_duty_day_warns_nobody(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _beata_on_duty(db)
    await login(client, "beata")

    response = await client.put(
        "/api/v1/availability/me/range",
        json={"kind": "prefer_not", "starts_on": _day(1), "ends_on": _day(1), "undo_id": None},
    )

    assert response.status_code == 200, response.text
    assert (await db.scalars(select(NotificationOutbox))).all() == []


async def _on_leave_by_role(client: AsyncClient) -> dict[str, bool]:
    response = await client.get("/api/v1/schedules/published")
    assert response.status_code == 200, response.text
    return {duty["role"]: duty["on_leave"] for duty in response.json()["current"]}


async def test_the_team_is_told_that_todays_holder_is_on_leave(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    # The frozen day is a working day: on a weekend or holiday no late shift is held.
    await _beata_on_duty(db)
    await login(client, "beata")
    assert await _on_leave_by_role(client) == {
        "primary": False,
        "secondary": False,
        "late_shift": False,
    }

    saved = await client.put(
        "/api/v1/availability/me/range",
        json={"kind": "leave", "starts_on": _day(0), "ends_on": _day(1), "undo_id": None},
    )
    assert saved.status_code == 200, saved.text

    await login(client, "adam")
    assert await _on_leave_by_role(client) == {
        "primary": True,
        "secondary": False,
        "late_shift": False,
    }


async def test_unavailability_today_is_not_reported_as_leave(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _beata_on_duty(db)
    await login(client, "beata")
    saved = await client.put(
        "/api/v1/availability/me/range",
        json={"kind": "unavailable", "starts_on": _day(0), "ends_on": _day(0), "undo_id": None},
    )
    assert saved.status_code == 200, saved.text

    assert (await _on_leave_by_role(client))["primary"] is False


async def test_a_viewer_is_not_told_who_is_on_leave(client: AsyncClient, db: AsyncSession) -> None:
    await _beata_on_duty(db)
    await create_user(db, "podglad", role=UserRole.viewer)
    await login(client, "beata")
    saved = await client.put(
        "/api/v1/availability/me/range",
        json={"kind": "leave", "starts_on": _day(0), "ends_on": _day(0), "undo_id": None},
    )
    assert saved.status_code == 200, saved.text

    await login(client, "podglad")
    assert (await _on_leave_by_role(client))["primary"] is False


async def test_a_leave_filed_for_someone_is_announced_to_them_as_a_leave(
    client: AsyncClient, db: AsyncSession
) -> None:
    member_id = await _beata_on_duty(db)
    await login(client, "koord")

    for kind, day in (("leave", 10), ("unavailable", 12)):
        saved = await client.put(
            f"/api/v1/availability/members/{member_id}/range",
            json={"kind": kind, "starts_on": _day(day), "ends_on": _day(day), "undo_id": None},
        )
        assert saved.status_code == 200, saved.text

    subjects = sorted(
        row.subject
        for row in (await db.scalars(select(NotificationOutbox))).all()
        if row.recipient == "beata@example.com"
    )
    assert [subject.split(":")[0] for subject in subjects] == [
        "Wpisano urlop w Twoim imieniu",
        "Zgłoszono dostępność w Twoim imieniu",
    ]


@pytest.mark.parametrize(
    ("kind", "word", "other"), [("leave", "Notatka", "Powód"), ("unavailable", "Powód", "Notatka")]
)
async def test_the_text_on_a_leave_filed_for_someone_is_mailed_as_a_note(
    client: AsyncClient, db: AsyncSession, kind: str, word: str, other: str
) -> None:
    """The app asks no reason for a leave, so its mail names none either."""
    member_id = await _beata_on_duty(db)
    await login(client, "koord")

    saved = await client.put(
        f"/api/v1/availability/members/{member_id}/range",
        json={
            "kind": kind,
            "starts_on": _day(10),
            "ends_on": _day(10),
            "note": "wyjazd rodzinny",
            "undo_id": None,
        },
    )
    assert saved.status_code == 200, saved.text

    [mail] = [
        row
        for row in (await db.scalars(select(NotificationOutbox))).all()
        if row.recipient == "beata@example.com"
    ]
    assert f"{word}: wyjazd rodzinny\n" in mail.body
    assert mail.html_body is not None
    assert f">{word}<" in mail.html_body
    assert "wyjazd rodzinny" in mail.html_body
    assert other not in mail.body + mail.html_body
