"""Who is left to take each role on a day: the count behind the overlap warning.

Per day and role, the people qualified who have neither "unavailable" nor
leave, against the people the day needs. As many is no reserve, fewer cannot
be staffed, and a day says nothing unless an entry is what brought it there.
"""

from datetime import date

from oncall.domain.staffing import staffing_without_reserve
from oncall.domain.team import AvailabilityPeriod
from oncall.domain.vocabulary import ONCALL_ROLES, AssignmentRole, AvailabilityKind
from tests.domain.fakes import member

#: A Wednesday, and the Saturday after it.
DAY = date(2030, 3, 13)
SATURDAY = date(2030, 3, 16)
PRIMARY = (AssignmentRole.primary,)
SECONDARY = (AssignmentRole.secondary,)
LATE_SHIFT = (AssignmentRole.late_shift,)


def on_leave(name: str, **kwargs):
    return member(
        name, availability=[AvailabilityPeriod(AvailabilityKind.leave, DAY, DAY)], **kwargs
    )


def counts(team, day: date = DAY) -> list[tuple]:
    return [
        (row.roles, row.available, row.needed) for row in staffing_without_reserve(team, day, day)
    ]


def test_a_day_with_everyone_available_says_nothing_however_small_the_team() -> None:
    assert counts([member("Anna"), member("Beata")]) == []


def test_two_people_left_for_the_pair_is_no_reserve() -> None:
    marek = on_leave("Marek")
    ola = member("Ola", unavailable=[DAY])

    [row] = staffing_without_reserve([member("Anna"), marek, ola, member("Piotr")], DAY, DAY)

    # "Unavailable" counts like leave; two people still cover the 11-19 with one to spare.
    assert (row.service_date, row.roles, row.available, row.needed) == (DAY, ONCALL_ROLES, 2, 2)
    assert row.away == (marek, ola)
    assert row.short is False


def test_one_person_left_cannot_staff_the_pair_and_is_the_last_for_the_shift() -> None:
    team = [member("Anna"), on_leave("Marek"), on_leave("Ola"), on_leave("Piotr")]

    assert counts(team) == [(ONCALL_ROLES, 1, 2), (LATE_SHIFT, 1, 1)]


def test_nobody_left_is_two_people_short_for_the_pair() -> None:
    assert counts([on_leave("Anna"), on_leave("Marek")]) == [
        (ONCALL_ROLES, 0, 2),
        (LATE_SHIFT, 0, 1),
    ]


def test_a_role_nobody_can_take_speaks_for_itself() -> None:
    """Three people still cover the pair, so only PRIMARY is named."""
    team = [
        on_leave("Anna", roles=PRIMARY),
        *(member(name, roles=SECONDARY) for name in ("Beata", "Celina", "Daria")),
    ]

    assert counts(team) == [(PRIMARY, 0, 1)]


def test_the_pair_is_not_named_when_one_of_its_roles_is_worse_off() -> None:
    """Two people are left for the pair, but both can only take SECONDARY."""
    team = [
        on_leave("Anna", roles=PRIMARY),
        member("Beata", roles=SECONDARY),
        member("Celina", roles=SECONDARY),
    ]

    assert counts(team) == [(PRIMARY, 0, 1)]


def test_the_pair_is_not_named_when_its_other_role_is_covered() -> None:
    """One person is left for the pair, and SECONDARY is not what is missing."""
    team = [on_leave("Anna", roles=PRIMARY), member("Beata", roles=SECONDARY)]

    assert counts(team) == [(PRIMARY, 0, 1)]


def test_a_short_role_and_one_with_no_reserve_each_speak_for_themselves() -> None:
    celina = on_leave("Celina", roles=SECONDARY)
    team = [
        on_leave("Anna", roles=PRIMARY),
        on_leave("Beata", roles=PRIMARY),
        celina,
        member("Daria", roles=SECONDARY),
    ]

    assert counts(team) == [(PRIMARY, 0, 1), (SECONDARY, 1, 1)]
    assert [
        row.roles for row in staffing_without_reserve(team, DAY, DAY) if celina in row.away
    ] == [SECONDARY]


def test_a_role_nobody_is_qualified_for_is_not_put_down_to_entries() -> None:
    team = [on_leave("Anna", roles=SECONDARY), member("Beata", roles=SECONDARY)]

    assert counts(team) == [(SECONDARY, 1, 1)]


def test_the_last_person_for_one_role_is_no_reserve_for_that_role() -> None:
    team = [
        on_leave("Anna", roles=PRIMARY),
        member("Beata", roles=PRIMARY),
        *(member(name, roles=SECONDARY) for name in ("Celina", "Daria")),
    ]

    assert counts(team) == [(PRIMARY, 1, 1)]


def test_the_shift_is_counted_on_working_days_only_and_days_come_in_order() -> None:
    team = [
        member("Anna", roles=LATE_SHIFT),
        member(
            "Beata",
            roles=LATE_SHIFT,
            availability=[AvailabilityPeriod(AvailabilityKind.leave, DAY, SATURDAY)],
        ),
    ]

    rows = staffing_without_reserve(team, DAY, SATURDAY)

    # Wednesday to Friday; the weekend has no 11-19.
    assert [(row.service_date.day, row.roles, row.available) for row in rows] == [
        (13, LATE_SHIFT, 1),
        (14, LATE_SHIFT, 1),
        (15, LATE_SHIFT, 1),
    ]


def test_a_person_qualified_for_no_role_is_not_counted() -> None:
    assert counts([member("Anna"), member("Beata"), on_leave("Celina", roles=())]) == []


def test_a_wish_is_not_an_absence() -> None:
    wishes = [
        member(name, availability=[AvailabilityPeriod(kind, DAY, DAY)])
        for name, kind in (
            ("Anna", AvailabilityKind.prefer_not),
            ("Beata", AvailabilityKind.prefer),
        )
    ]

    assert counts(wishes) == []
