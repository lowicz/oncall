"""Who reads whose availability on the calendar.

Everyone inside the team sees what each colleague reported; the reason stays
the author's and the coordinators'. Viewers see no availability, and seeing a
colleague's entry gives a member no way to change it.
"""

from datetime import timedelta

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
