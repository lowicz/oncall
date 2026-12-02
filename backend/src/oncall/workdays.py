"""The Polish working-day calendar, in one place.

A working day is Monday to Friday that is not a Polish statutory holiday. The
11-19 shift exists only on those days, so the solver, every read path and the
CSV import have to answer this question identically. The `holidays` package is
the single source of statutory holidays for every path.
"""

from collections.abc import Container
from datetime import date, timedelta
from functools import lru_cache

import holidays as country_holidays

from oncall.i18n import Language, request_language

#: The `holidays` locale that names Polish holidays in each interface language.
_HOLIDAY_LOCALES: dict[Language, str] = {"pl": "pl", "en": "en_US"}


@lru_cache(maxsize=64)
def _polish_holiday_years(
    first_year: int, last_year: int, language: Language
) -> tuple[tuple[date, str], ...]:
    """Build the immutable statutory calendar once for a year span and language."""
    return tuple(
        country_holidays.country_holidays(
            "PL", years=range(first_year, last_year + 1), language=_HOLIDAY_LOCALES[language]
        ).items()
    )


def polish_holiday_names(starts_on: date, ends_on: date) -> dict[date, str]:
    """Named Polish statutory holidays clipped to the requested range.

    The names follow the language of the request being served; the dates do
    not depend on it.
    """
    names = _polish_holiday_years(starts_on.year, ends_on.year, request_language())
    return {day: name for day, name in names if starts_on <= day <= ends_on}


def polish_holidays(starts_on: date, ends_on: date) -> set[date]:
    """The same calendar as a set, for the callers that only ask yes or no."""
    return set(polish_holiday_names(starts_on, ends_on))


def is_working_day(day: date, holidays: Container[date]) -> bool:
    return day.weekday() < 5 and day not in holidays


def polish_working_days(starts_on: date, ends_on: date) -> int:
    """How many Polish working days the range holds, both ends included."""
    holidays = polish_holidays(starts_on, ends_on)
    return sum(
        is_working_day(starts_on + timedelta(days=offset), holidays)
        for offset in range((ends_on - starts_on).days + 1)
    )


def is_polish_working_day(day: date) -> bool:
    """`is_working_day` against the Polish calendar of that day's year."""
    return is_working_day(day, polish_holidays(day, day))


def previous_working_day(day: date) -> date:
    """The last Polish working day before `day`."""
    day -= timedelta(days=1)
    while not is_polish_working_day(day):
        day -= timedelta(days=1)
    return day


def next_working_day(day: date) -> date:
    """The first Polish working day after `day`."""
    day += timedelta(days=1)
    while not is_polish_working_day(day):
        day += timedelta(days=1)
    return day
