"""What the digest reads of the team's availability on every worker poll."""

from datetime import date

from oncall.domain.vocabulary import AvailabilityKind
from oncall.infrastructure.sqlalchemy.availability_model import Availability
from oncall.infrastructure.sqlalchemy.calendar import SqlAlchemyCalendarRoster
from tests.conftest import create_member, create_user

THURSDAY = date(2026, 12, 10)
WEEK_LATER = date(2026, 12, 17)
YEAR_END = date(2026, 12, 31)


async def test_only_leave_still_running_or_ahead_is_read(db) -> None:
    async def member(name: str, *entries, active_from: date, active_until: date | None = None):
        user = await create_user(db, name.lower(), display_name=name)
        row = await create_member(db, user, display_name=name, active_from=active_from)
        row.active_until = active_until
        db.add_all(
            Availability(member_id=row.id, kind=kind, starts_on=first, ends_on=last)
            for kind, first, last in entries
        )
        return row

    leave = AvailabilityKind.leave
    joined = date(2026, 1, 1)
    left = date(2026, 12, 9)
    marek = await member(
        "Marek",
        (leave, date(2026, 12, 1), date(2026, 12, 9)),
        (leave, THURSDAY, WEEK_LATER),
        (leave, date(2026, 12, 18), YEAR_END),
        active_from=joined,
    )
    await member(
        "Anna",
        (AvailabilityKind.unavailable, THURSDAY, THURSDAY),
        active_from=joined,
    )
    ola = await member("Ola", (leave, THURSDAY, THURSDAY), active_from=joined, active_until=left)
    await member("Piotr", (leave, THURSDAY, THURSDAY), active_from=joined, active_until=left)
    await member("Zofia", (leave, THURSDAY, date(2026, 12, 20)), active_from=date(2026, 12, 18))
    await db.commit()

    entries = await SqlAlchemyCalendarRoster(db).leave_entries(THURSDAY, WEEK_LATER, {ola.id})

    assert sorted(entries, key=lambda entry: entry[1:]) == [
        (marek.id, "Marek", THURSDAY, WEEK_LATER),
        (marek.id, "Marek", date(2026, 12, 18), YEAR_END),
        (ola.id, "Ola", THURSDAY, THURSDAY),
    ]
