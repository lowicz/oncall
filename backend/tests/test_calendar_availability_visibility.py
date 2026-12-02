"""Who reads whose availability on the calendar.

Everyone inside the team sees what each colleague reported; the reason stays
the author's and the coordinators'. Viewers see no availability, and seeing a
colleague's entry gives a member no way to change it.
"""

from datetime import date, timedelta

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from oncall.domain.clock import business_today
from oncall.domain.vocabulary import AvailabilityKind, UserRole
from oncall.infrastructure.sqlalchemy.availability_model import Availability
from tests.conftest import create_member, create_user, login

DAY = business_today() + timedelta(days=7)


async def _team(db: AsyncSession) -> dict[str, str]:
    """Anna and Beata in rotation, each with one entry and a reason."""
    ids = {}
    for username, name, kind, note in (
        ("anna", "Anna", AvailabilityKind.prefer_not, "dentysta"),
        ("beata", "Beata", AvailabilityKind.unavailable, "urlop"),
    ):
        member = await create_member(db, await create_user(db, username), display_name=name)
        db.add(Availability(member_id=member.id, kind=kind, starts_on=DAY, ends_on=DAY, note=note))
        ids[name] = str(member.id)
    await db.commit()
    return ids


async def _availability(client: AsyncClient, username: str) -> dict[str, tuple[str, str | None]]:
    await login(client, username)
    response = await client.get(
        "/api/v1/calendar", params={"starts_on": str(DAY), "ends_on": str(DAY)}
    )
    assert response.status_code == 200, response.text
    return {
        item["member_id"]: (item["kind"], item["note"]) for item in response.json()["availability"]
    }


async def test_a_member_sees_colleagues_availability_without_their_reasons(client, db) -> None:
    ids = await _team(db)

    assert await _availability(client, "anna") == {
        ids["Anna"]: ("prefer_not", "dentysta"),
        ids["Beata"]: ("unavailable", None),
    }


async def test_a_coordinator_sees_everyones_availability_with_reasons(client, db) -> None:
    ids = await _team(db)
    await create_user(db, "koordynator", role=UserRole.coordinator)

    assert await _availability(client, "koordynator") == {
        ids["Anna"]: ("prefer_not", "dentysta"),
        ids["Beata"]: ("unavailable", "urlop"),
    }


async def test_a_viewer_sees_no_availability(client, db) -> None:
    await _team(db)
    await create_user(db, "podglad", role=UserRole.viewer)

    assert await _availability(client, "podglad") == {}


async def test_seeing_a_colleagues_availability_does_not_let_a_member_change_it(client, db) -> None:
    ids = await _team(db)
    await login(client, "anna")

    entry = {"kind": "prefer", "starts_on": str(DAY), "ends_on": str(DAY)}
    beata = f"/api/v1/availability/members/{ids['Beata']}"
    assert (await client.post(beata, json=entry)).status_code == 403
    assert (await client.put(f"{beata}/range", json=entry)).status_code == 403


async def test_an_entry_past_the_range_is_cut_to_it_and_keeps_its_whole_dates(client, db) -> None:
    """Leave of 7 - 18 December read from a 10 - 16 December window."""
    member = await create_member(db, await create_user(db, "anna"), display_name="Anna")
    db.add(
        Availability(
            member_id=member.id,
            kind=AvailabilityKind.leave,
            starts_on=date(2026, 12, 7),
            ends_on=date(2026, 12, 18),
        )
    )
    await db.commit()
    await login(client, "anna")

    response = await client.get(
        "/api/v1/calendar", params={"starts_on": "2026-12-10", "ends_on": "2026-12-16"}
    )

    assert response.status_code == 200, response.text
    assert response.json()["availability"] == [
        {
            "member_id": str(member.id),
            "kind": "leave",
            "starts_on": "2026-12-10",
            "ends_on": "2026-12-16",
            "entry_starts_on": "2026-12-07",
            "entry_ends_on": "2026-12-18",
            # Two working weeks: the count is of the whole entry, not of the window.
            "entry_working_days": 10,
            "note": None,
        }
    ]
