"""The overlap warning: roles that leave or "unavailable" leave without reserve.

Whoever saves the entry is told in the answer, and is never refused; the
coordinators read the same count in the calendar, from today on.
"""

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from oncall.domain.vocabulary import AvailabilityKind, UserRole
from oncall.infrastructure.sqlalchemy.availability_model import Availability
from tests.conftest import create_member, create_published_schedule, create_user, login

pytestmark = pytest.mark.usefixtures("frozen_clock")

PAIR = ["primary", "secondary"]


async def _team(db: AsyncSession) -> None:
    """Anna, Beata and the coordinator Celina take every role. Today is
    Tuesday 15 September 2026; Beata is on leave from Monday to Friday, and
    the schedule is published for that week."""
    for username, role in (
        ("anna", UserRole.member),
        ("beata", UserRole.member),
        ("celina", UserRole.coordinator),
    ):
        user = await create_user(db, username, role=role)
        member = await create_member(
            db, user, display_name=username.title(), active_from=date(2026, 1, 1)
        )
        if username == "beata":
            db.add(
                Availability(
                    member_id=member.id,
                    kind=AvailabilityKind.leave,
                    starts_on=date(2026, 9, 14),
                    ends_on=date(2026, 9, 18),
                )
            )
    await db.commit()
    await create_published_schedule(
        db, starts_on=date(2026, 9, 14), days=5, primary=["Celina"], secondary=["Beata"]
    )


def _row(day: int, roles: list[str], available: int, needed: int, **more) -> dict:
    return {
        "service_date": f"2026-09-{day}",
        "roles": roles,
        "available": available,
        "needed": needed,
        **more,
    }


async def _paint(client: AsyncClient, path: str, kind: str = "leave"):
    """Thursday to Monday."""
    response = await client.put(
        f"/api/v1/availability/{path}/range",
        json={"kind": kind, "starts_on": "2026-09-17", "ends_on": "2026-09-21"},
    )
    assert response.status_code == 200, response.text
    return response.json()


async def test_saving_a_leave_answers_with_the_days_it_leaves_without_reserve(client, db) -> None:
    await _team(db)
    await login(client, "anna")

    saved = await _paint(client, "me")

    with_beata = {"scheduled": True, "also_on_leave": ["Beata"]}
    weekend = {"scheduled": False, "also_on_leave": []}
    assert saved["kind"] == "leave"
    assert saved["staffing"] == [
        # Only Celina is left: one short for the pair, the last for the 11-19.
        _row(17, PAIR, 1, 2, **with_beata),
        _row(17, ["late_shift"], 1, 1, **with_beata),
        _row(18, PAIR, 1, 2, **with_beata),
        _row(18, ["late_shift"], 1, 1, **with_beata),
        # Beata is back: two people for the pair, which nobody has scheduled yet.
        _row(19, PAIR, 2, 2, **weekend),
        _row(20, PAIR, 2, 2, **weekend),
        _row(21, PAIR, 2, 2, **weekend),
    ]


async def test_an_entry_on_behalf_and_a_wish_answer_alike(client, db) -> None:
    await _team(db)
    await login(client, "celina")
    anna = (await client.get("/api/v1/team")).json()[0]

    on_behalf = await _paint(client, f"members/{anna['id']}", "unavailable")
    wish = await _paint(client, "me", "prefer_not")

    assert [row["service_date"] for row in on_behalf["staffing"][:2]] == ["2026-09-17"] * 2
    assert wish["staffing"] == []


async def test_a_single_entry_is_answered_with_the_same_notice(client, db) -> None:
    await _team(db)
    await login(client, "anna")

    response = await client.post(
        "/api/v1/availability/me",
        json={"kind": "unavailable", "starts_on": "2026-09-19", "ends_on": "2026-09-19"},
    )

    assert response.status_code == 201, response.text
    assert response.json()["staffing"] == [_row(19, PAIR, 2, 2, scheduled=False, also_on_leave=[])]


async def _staffing(client: AsyncClient, username: str) -> list[dict]:
    await login(client, username)
    response = await client.get(
        "/api/v1/calendar", params={"starts_on": "2026-09-10", "ends_on": "2026-09-22"}
    )
    assert response.status_code == 200, response.text
    return response.json()["staffing"]


async def test_the_calendar_gives_coordinators_the_count_from_today_on(client, db) -> None:
    await _team(db)
    await login(client, "anna")
    await _paint(client, "me")

    # Monday the 14th has passed; on the 22nd everyone is back.
    assert await _staffing(client, "celina") == [
        _row(15, PAIR, 2, 2),
        _row(16, PAIR, 2, 2),
        _row(17, PAIR, 1, 2),
        _row(17, ["late_shift"], 1, 1),
        _row(18, PAIR, 1, 2),
        _row(18, ["late_shift"], 1, 1),
        _row(19, PAIR, 2, 2),
        _row(20, PAIR, 2, 2),
        _row(21, PAIR, 2, 2),
    ]


async def test_the_count_is_not_given_to_members(client, db) -> None:
    """Who is qualified for what is the coordinators' to read."""
    await _team(db)

    assert await _staffing(client, "anna") == []
