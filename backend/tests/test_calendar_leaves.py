"""The leaves the calendar gives the team: each whole, whatever days are read.

A leave is every leave entry of one person on consecutive days, with its real
first and last day, the Polish working days between them, and the duties the
person still holds in it from the start of the days read to its end.
"""

from datetime import date

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from oncall.domain.vocabulary import AvailabilityKind, UserRole
from oncall.infrastructure.sqlalchemy.availability_model import Availability
from oncall.infrastructure.sqlalchemy.team_models import TeamMember
from tests.conftest import create_member, create_published_schedule, create_user, login

LEAVE = AvailabilityKind.leave


async def _person(
    db: AsyncSession, name: str, *entries: tuple[date, date, AvailabilityKind]
) -> TeamMember:
    user = await create_user(db, name.lower())
    member = await create_member(db, user, display_name=name, active_from=date(2026, 1, 1))
    db.add_all(
        Availability(member_id=member.id, kind=kind, starts_on=first, ends_on=last)
        for first, last, kind in entries
    )
    await db.commit()
    return member


async def _leaves(client: AsyncClient, username: str, starts_on: str, ends_on: str) -> list[dict]:
    await login(client, username)
    response = await client.get(
        "/api/v1/calendar", params={"starts_on": starts_on, "ends_on": ends_on}
    )
    assert response.status_code == 200, response.text
    return response.json()["leaves"]


async def test_a_leave_split_on_a_past_day_keeps_its_real_start(client, db) -> None:
    """Monday to Friday, the rest of it painted again on the Wednesday."""
    anna = await _person(
        db,
        "Anna",
        (date(2026, 12, 9), date(2026, 12, 11), LEAVE),
        (date(2026, 12, 7), date(2026, 12, 8), LEAVE),
    )

    assert await _leaves(client, "anna", "2026-12-09", "2027-01-08") == [
        {
            "member_id": str(anna.id),
            "display_name": "Anna",
            "starts_on": "2026-12-07",
            "ends_on": "2026-12-11",
            "working_days": 5,
            "duties": [],
        }
    ]


async def test_a_leave_that_goes_on_in_an_entry_past_the_range_keeps_its_real_end(
    client, db
) -> None:
    await _person(
        db,
        "Anna",
        (date(2026, 12, 28), date(2027, 1, 1), LEAVE),
        (date(2027, 1, 2), date(2027, 1, 8), LEAVE),
    )

    [leave] = await _leaves(client, "anna", "2026-12-02", "2027-01-01")

    # 28 - 31 December, then 4, 5, 7 and 8 January: New Year, the weekend and
    # Epiphany are no working days.
    assert (leave["starts_on"], leave["ends_on"], leave["working_days"]) == (
        "2026-12-28",
        "2027-01-08",
        8,
    )


async def test_the_duties_of_a_leave_are_read_to_its_end(client, db) -> None:
    await _person(db, "Anna", (date(2026, 12, 20), date(2027, 1, 15), LEAVE))
    await _person(db, "Beata")
    for day, days in (
        (date(2026, 12, 19), 1),
        (date(2026, 12, 28), 1),
        (date(2027, 1, 13), 4),
    ):
        # Anna holds PRIMARY; her duties of 19 December and 16 January lie
        # outside the leave.
        await create_published_schedule(
            db, starts_on=day, days=days, primary=["Anna"], secondary=["Beata"]
        )

    [leave] = await _leaves(client, "beata", "2026-12-02", "2027-01-01")

    assert leave["duties"] == [
        {"service_date": "2026-12-28", "role": "primary"},
        {"service_date": "2027-01-13", "role": "primary"},
        {"service_date": "2027-01-14", "role": "primary"},
        {"service_date": "2027-01-15", "role": "primary"},
    ]


async def test_a_running_leave_counts_duties_from_the_first_day_read(client, db) -> None:
    await _person(db, "Anna", (date(2026, 12, 7), date(2026, 12, 11), LEAVE))
    await _person(db, "Beata")
    await create_published_schedule(
        db,
        starts_on=date(2026, 12, 7),
        days=3,
        primary=["Beata"],
        secondary=["Anna"],
        late_shift=["Beata"],
    )

    [leave] = await _leaves(client, "anna", "2026-12-09", "2027-01-08")

    assert leave["duties"] == [{"service_date": "2026-12-09", "role": "secondary"}]


async def test_only_leave_of_one_person_on_consecutive_days_is_joined(client, db) -> None:
    await _person(
        db,
        "Anna",
        # A weekend between two weeks is open to a duty, so these are two leaves.
        (date(2026, 12, 7), date(2026, 12, 11), LEAVE),
        (date(2026, 12, 14), date(2026, 12, 15), LEAVE),
        (date(2026, 12, 16), date(2026, 12, 18), AvailabilityKind.unavailable),
        # Outside the days read.
        (date(2026, 12, 30), date(2026, 12, 31), LEAVE),
    )
    await _person(db, "Beata", (date(2026, 12, 12), date(2026, 12, 13), LEAVE))

    leaves = await _leaves(client, "anna", "2026-12-09", "2026-12-20")

    assert [(item["display_name"], item["starts_on"], item["ends_on"]) for item in leaves] == [
        ("Anna", "2026-12-07", "2026-12-11"),
        ("Anna", "2026-12-14", "2026-12-15"),
        ("Beata", "2026-12-12", "2026-12-13"),
    ]


async def test_a_viewer_reads_no_leaves(client, db) -> None:
    await _person(db, "Anna", (date(2026, 12, 7), date(2027, 1, 15), LEAVE))
    await create_user(db, "podglad", role=UserRole.viewer)

    assert await _leaves(client, "podglad", "2026-12-09", "2026-12-20") == []
