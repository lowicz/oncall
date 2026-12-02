"""The seasonal accent: which decorations a day carries, and how a
deployment's setting reaches the interface."""

from datetime import UTC, date, datetime

import pytest

from oncall.accent import WINTER_SEASON, accents_on, doodle_of, easter_sunday, in_season
from oncall.config import Settings
from oncall.routes import system
from tests.frozen_clock import FrozenClock


@pytest.mark.parametrize(
    "easter",
    [
        date(2008, 3, 23),
        date(2024, 3, 31),
        date(2026, 4, 5),
        date(2027, 3, 28),
        date(2029, 4, 1),
        date(2038, 4, 25),
    ],
    ids=str,
)
def test_easter_sunday_is_the_known_date(easter: date) -> None:
    assert easter_sunday(easter.year) == easter


@pytest.mark.parametrize(
    ("day", "inside"),
    [
        (date(2026, 12, 5), False),
        (date(2026, 12, 6), True),
        (date(2026, 12, 31), True),
        (date(2027, 1, 1), True),
        (date(2027, 1, 6), True),
        (date(2027, 1, 7), False),
        (date(2027, 6, 17), False),
    ],
    ids=str,
)
def test_the_winter_season_runs_across_new_year_with_both_ends_included(
    day: date, inside: bool
) -> None:
    assert in_season(day, *WINTER_SEASON) is inside


@pytest.mark.parametrize(
    ("day", "inside"),
    [
        (date(2027, 1, 31), False),
        (date(2027, 2, 1), True),
        (date(2028, 2, 29), True),
        (date(2027, 3, 1), False),
    ],
    ids=str,
)
def test_a_season_inside_one_year_does_not_wrap(day: date, inside: bool) -> None:
    assert in_season(day, "02-01", "02-29") is inside


@pytest.mark.parametrize(
    ("day", "doodle"),
    [
        (date(2026, 12, 31), "sparkle"),
        (date(2027, 1, 1), "sparkle"),
        (date(2027, 2, 4), "doughnut"),
        (date(2027, 2, 14), "heart"),
        (date(2027, 3, 28), "egg"),
        (date(2027, 3, 29), "egg"),
        (date(2027, 4, 1), "flip"),
        (date(2027, 3, 30), None),
        (date(2027, 6, 17), None),
    ],
    ids=str,
)
def test_seven_days_of_a_year_carry_a_doodle(day: date, doodle: str | None) -> None:
    assert doodle_of(day) == doodle


def test_a_movable_feast_wins_the_day_it_shares_with_a_fixed_one() -> None:
    # Easter Sunday on 1 April, and Fat Thursday on 14 February.
    assert doodle_of(date(2029, 4, 1)) == "egg"
    assert easter_sunday(2075) == date(2075, 4, 7)
    assert doodle_of(date(2075, 2, 14)) == "doughnut"


def test_no_pack_draws_nothing_on_any_day() -> None:
    assert accents_on(date(2026, 12, 24), (), WINTER_SEASON) == []
    assert accents_on(date(2027, 1, 1), (), WINTER_SEASON) == []


def test_each_pack_answers_for_its_own_days() -> None:
    both = ("winter", "doodles")
    assert accents_on(date(2026, 12, 24), both, WINTER_SEASON) == ["winter"]
    assert accents_on(date(2027, 1, 1), both, WINTER_SEASON) == ["winter", "sparkle"]
    assert accents_on(date(2027, 2, 4), both, WINTER_SEASON) == ["doughnut"]
    assert accents_on(date(2027, 6, 17), both, WINTER_SEASON) == []
    assert accents_on(date(2027, 1, 1), ("winter",), WINTER_SEASON) == ["winter"]
    assert accents_on(date(2027, 1, 1), ("doodles",), WINTER_SEASON) == ["sparkle"]


def test_a_season_of_the_deployments_own_moves_winter_and_leaves_the_doodles() -> None:
    both = ("winter", "doodles")
    assert accents_on(date(2026, 12, 1), both, ("12-01", "12-26")) == ["winter"]
    assert accents_on(date(2027, 1, 1), both, ("12-01", "12-26")) == ["sparkle"]


async def _accent_served(client, monkeypatch, settings: Settings, instant: datetime) -> list[str]:
    monkeypatch.setattr(system, "get_settings", lambda: settings)
    monkeypatch.setattr("oncall.domain.clock.system_clock", FrozenClock(instant))
    response = await client.get("/api/v1/config")
    assert response.status_code == 200
    return response.json()["accent"]


async def test_the_interface_is_told_nothing_unless_the_deployment_opts_in(
    client, monkeypatch
) -> None:
    christmas_eve = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)

    assert await _accent_served(client, monkeypatch, Settings(), christmas_eve) == []
    assert await _accent_served(
        client, monkeypatch, Settings(accent="winter,doodles"), christmas_eve
    ) == ["winter"]


async def test_the_season_starts_with_the_warsaw_day_not_the_utc_one(client, monkeypatch) -> None:
    settings = Settings(accent="winter")

    # 23:30 UTC on the fifth is already half past midnight on the sixth in Warsaw.
    still_fifth = datetime(2026, 12, 5, 22, 30, tzinfo=UTC)
    already_sixth = datetime(2026, 12, 5, 23, 30, tzinfo=UTC)

    assert await _accent_served(client, monkeypatch, settings, still_fifth) == []
    assert await _accent_served(client, monkeypatch, settings, already_sixth) == ["winter"]


async def test_the_deployments_own_season_decides_when_winter_is_served(
    client, monkeypatch
) -> None:
    settings = Settings(accent="winter", accent_from="12-01", accent_until="12-26")

    assert await _accent_served(
        client, monkeypatch, settings, datetime(2026, 12, 2, 12, 0, tzinfo=UTC)
    ) == ["winter"]
    assert (
        await _accent_served(
            client, monkeypatch, settings, datetime(2026, 12, 27, 12, 0, tzinfo=UTC)
        )
        == []
    )
