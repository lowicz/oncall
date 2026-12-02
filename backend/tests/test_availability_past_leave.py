"""Leave recorded after the fact.

Days that have passed are closed to everyone, with one exception: a
coordinator or an admin may write a leave there, for anyone including
themself, as far back as the fairness window. The team reads that the leave
was written afterwards, by whom and when, from the entry itself.
"""

import uuid
from datetime import UTC, date, datetime

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from oncall.domain.clock import as_utc
from oncall.domain.vocabulary import UserRole
from oncall.infrastructure.sqlalchemy.audit_model import AuditEvent
from oncall.infrastructure.sqlalchemy.availability_model import Availability
from oncall.infrastructure.sqlalchemy.notification_models import NotificationOutbox
from oncall.infrastructure.sqlalchemy.team_models import TeamMember
from tests.conftest import create_member, create_published_schedule, create_user, login
from tests.frozen_clock import FrozenClock

#: The frozen clock reads 15 September 2026, a Tuesday.
TODAY = date(2026, 9, 15)


async def _team(db: AsyncSession) -> tuple[TeamMember, TeamMember]:
    """Beata in the rotation, and Adam, a coordinator who is in it as well."""
    beata = await create_member(
        db,
        await create_user(db, "beata", display_name="Beata Lis", email="beata@example.com"),
        display_name="Beata Lis",
        active_from=date(2025, 1, 1),
    )
    adam = await create_member(
        db,
        await create_user(db, "adam", role=UserRole.coordinator, display_name="Adam Nowicki"),
        display_name="Adam Nowicki",
        active_from=date(2025, 1, 1),
    )
    return beata, adam


async def _paint(client: AsyncClient, path: str, starts_on: str, ends_on: str, **body):
    return await client.put(
        f"/api/v1/availability/{path}/range",
        json={"kind": "leave", "starts_on": starts_on, "ends_on": ends_on, **body},
    )


async def _calendar_entries(client: AsyncClient, username: str) -> list[tuple]:
    await login(client, username)
    response = await client.get(
        "/api/v1/calendar", params={"starts_on": "2026-08-20", "ends_on": "2026-10-10"}
    )
    assert response.status_code == 200, response.text
    return sorted(
        (item["kind"], item["entry_starts_on"], item["backfilled_on"], item["backfilled_by"])
        for item in response.json()["availability"]
    )


async def test_a_coordinator_adds_a_leave_after_the_fact_and_the_team_reads_who_and_when(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    beata, _ = await _team(db)
    await create_member(db, await create_user(db, "celina"), display_name="Celina")
    await login(client, "adam")

    saved = await _paint(client, f"members/{beata.id}", "2026-09-07", "2026-09-09")

    assert saved.status_code == 200, saved.text
    [event] = (
        await db.scalars(
            select(AuditEvent).where(AuditEvent.action == "availability.created_on_behalf")
        )
    ).all()
    assert event.summary == (
        "Adam Nowicki w imieniu Beata Lis: urlop 2026-09-07 – 2026-09-09, dopisany po fakcie"
    )
    # Beata is told as for every entry made for her; nobody is asked to take a duty over.
    outbox = (await db.scalars(select(NotificationOutbox))).all()
    assert [row.context["event"] for row in outbox] == ["availability_created_on_behalf"]
    assert await _calendar_entries(client, "celina") == [
        ("leave", "2026-09-07", "2026-09-15", "Adam Nowicki")
    ]


async def test_a_coordinator_adds_their_own_leave_after_the_fact_and_it_is_just_as_visible(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    await _team(db)
    await login(client, "adam")

    saved = await _paint(client, "me", "2026-09-14", "2026-09-14")

    assert saved.status_code == 200, saved.text
    event = await db.scalar(select(AuditEvent).where(AuditEvent.action == "availability.created"))
    assert event.summary == "Adam Nowicki: urlop 2026-09-14 – 2026-09-14, dopisany po fakcie"
    assert await _calendar_entries(client, "beata") == [
        ("leave", "2026-09-14", "2026-09-15", "Adam Nowicki")
    ]


async def test_an_entry_written_ahead_of_its_first_day_carries_no_mark(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    beata, _ = await _team(db)
    await login(client, "adam")
    path = f"members/{beata.id}"
    assert (await _paint(client, path, "2026-09-15", "2026-09-16")).status_code == 200
    # Only a leave is marked: an entry of another kind may begin before today
    # while it still runs, and says nothing about it.
    assert (
        await _paint(client, path, "2026-09-10", "2026-09-15", kind="unavailable")
    ).status_code == 200
    audited = (
        await db.scalars(
            select(AuditEvent).where(AuditEvent.action == "availability.created_on_behalf")
        )
    ).all()
    assert all("po fakcie" not in event.summary for event in audited)

    assert await _calendar_entries(client, "beata") == [
        ("leave", "2026-09-16", None, None),
        ("unavailable", "2026-09-10", None, None),
    ]


async def test_the_past_stays_closed_to_a_member_and_to_every_other_kind(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    beata, _ = await _team(db)

    await login(client, "beata")
    own = await _paint(client, "me", "2026-09-07", "2026-09-09")
    cleared = await _paint(client, "me", "2026-09-07", "2026-09-09", kind=None)
    await login(client, "adam")
    other_kind = await _paint(
        client, f"members/{beata.id}", "2026-09-07", "2026-09-09", kind="unavailable"
    )

    for refused in (own, cleared, other_kind):
        assert refused.status_code == 422, refused.text
        assert refused.json()["detail"] == "Nie można dodać dostępności w całości w przeszłości"
    assert await db.scalar(select(Availability)) is None


async def test_a_leave_after_the_fact_reaches_twelve_months_back_and_no_further(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    beata, _ = await _team(db)
    await login(client, "adam")
    path = f"members/{beata.id}"

    too_old = await _paint(client, path, "2025-09-14", "2025-09-20")
    oldest = await _paint(client, path, "2025-09-15", "2025-09-20")

    assert too_old.status_code == 422, too_old.text
    assert too_old.json()["detail"] == "Urlop można dopisać albo usunąć najwyżej 12 miesięcy wstecz"
    assert oldest.status_code == 200, oldest.text


async def test_a_leave_is_refused_on_a_passed_day_with_a_served_duty_and_nothing_changes(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    beata, _ = await _team(db)
    await create_published_schedule(
        db, starts_on=date(2026, 9, 9), days=2, primary=["Adam Nowicki", "Beata Lis"]
    )
    db.add(
        Availability(
            member_id=beata.id, kind="prefer", starts_on=date(2026, 9, 8), ends_on=date(2026, 9, 8)
        )
    )
    await db.commit()
    await login(client, "adam")

    refused = await _paint(client, f"members/{beata.id}", "2026-09-08", "2026-09-11")
    in_english = await client.put(
        f"/api/v1/availability/members/{beata.id}/range",
        json={"kind": "leave", "starts_on": "2026-09-10", "ends_on": "2026-09-10"},
        headers={"Accept-Language": "en"},
    )

    assert refused.status_code == 409, refused.text
    assert refused.json()["detail"] == (
        "10-09-2026: w tym dniu jest odbyty dyżur (PRIMARY, SECONDARY, 11–19). "
        "Urlopu nie da się tu dopisać. Najpierw popraw obsadę tego dnia w grafiku."
    )
    assert in_english.json()["detail"] == (
        "10-09-2026: a duty was served on this day (PRIMARY, SECONDARY, 11–19). "
        "Leave cannot be added here. Correct who held this day in the schedule first."
    )
    # The stroke is one unit of work: the entry it would have painted over is untouched.
    db.expire_all()
    rows = (await db.scalars(select(Availability))).all()
    assert [(row.kind.value, row.starts_on) for row in rows] == [("prefer", date(2026, 9, 8))]
    assert (
        await db.scalar(select(AuditEvent).where(AuditEvent.entity_type == "availability")) is None
    )


async def test_cutting_a_leave_written_ahead_never_makes_the_rest_look_written_afterwards(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    await _team(db)
    written = datetime(2026, 9, 1, 8, 0, tzinfo=UTC)
    frozen_clock.instant = written
    await login(client, "beata")
    assert (await _paint(client, "me", "2026-09-10", "2026-09-20")).status_code == 200

    frozen_clock.instant = datetime(2026, 9, 15, 10, 0, tzinfo=UTC)
    await login(client, "beata")
    undo_id = str(uuid.uuid4())
    cleared = await _paint(client, "me", "2026-09-17", "2026-09-18", kind=None, undo_id=undo_id)

    assert cleared.status_code == 200, cleared.text
    assert await _calendar_entries(client, "adam") == [
        ("leave", "2026-09-10", None, None),
        ("leave", "2026-09-19", None, None),
    ]

    # The Undo puts the cleared days back as part of the same leave.
    await login(client, "beata")
    undone = await client.post(f"/api/v1/availability/me/range/undo/{undo_id}")
    assert undone.status_code == 204, undone.text
    db.expire_all()
    rows = (await db.scalars(select(Availability).order_by(Availability.starts_on))).all()
    assert [(row.starts_on.day, as_utc(row.created_at)) for row in rows] == [
        (10, written),
        (17, written),
        (19, written),
    ]


async def test_a_coordinator_clears_a_leave_after_the_fact_and_the_undo_puts_everything_back(
    client: AsyncClient, db: AsyncSession, frozen_clock: FrozenClock
) -> None:
    """Beata's "nie mogę" began last week and still runs; her leave of the
    week before was added by mistake."""
    beata, _ = await _team(db)
    db.add_all(
        [
            Availability(
                member_id=beata.id,
                kind="leave",
                starts_on=date(2026, 9, 1),
                ends_on=date(2026, 9, 4),
            ),
            Availability(
                member_id=beata.id,
                kind="unavailable",
                starts_on=date(2026, 9, 10),
                ends_on=date(2026, 9, 18),
                note="szkolenie",
            ),
        ]
    )
    await db.commit()
    await login(client, "adam")
    path = f"members/{beata.id}"

    async def listed() -> list[tuple]:
        response = await client.get(f"/api/v1/availability/{path}")
        return [(row["kind"], row["starts_on"], row["ends_on"]) for row in response.json()]

    before = await listed()
    undo_id = str(uuid.uuid4())
    cleared = await _paint(client, path, "2026-09-02", "2026-09-16", kind=None, undo_id=undo_id)

    assert cleared.status_code == 200, cleared.text
    # The leave is gone from the stroke's passed days; "nie mogę" lost only today and later.
    assert await listed() == [
        ("leave", "2026-09-01", "2026-09-01"),
        ("unavailable", "2026-09-10", "2026-09-14"),
        ("unavailable", "2026-09-17", "2026-09-18"),
    ]
    removed = (
        await db.scalars(
            select(AuditEvent)
            .where(AuditEvent.action == "availability.deleted_on_behalf")
            .order_by(AuditEvent.summary)
        )
    ).all()
    assert [event.summary for event in removed] == [
        "Adam Nowicki w imieniu Beata Lis: usunięto „nie mogę” 2026-09-15 – 2026-09-16",
        "Adam Nowicki w imieniu Beata Lis: usunięto „urlop” 2026-09-02 – 2026-09-04",
    ]

    undone = await client.post(f"/api/v1/availability/{path}/range/undo/{undo_id}")
    assert undone.status_code == 204, undone.text
    assert await listed() == [
        ("leave", "2026-09-01", "2026-09-01"),
        ("leave", "2026-09-02", "2026-09-04"),
        ("unavailable", "2026-09-10", "2026-09-16"),
        ("unavailable", "2026-09-17", "2026-09-18"),
    ]
    assert before == [
        ("leave", "2026-09-01", "2026-09-04"),
        ("unavailable", "2026-09-10", "2026-09-18"),
    ]
