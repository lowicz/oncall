"""The opt-in seasonal accent: which decorations the interface draws today.

A deployment lists packs in ``ONCALL_ACCENT``; none is the default. Each pack
carries its own calendar, so the setting is written once and left, and the
answer changes with the Warsaw business date: ``winter`` holds through its
season, ``doodles`` names the one drawing its day puts on the logo mark.
The interface draws what ``/api/v1/config`` lists and keeps no calendar of
its own.
"""

from collections.abc import Collection
from datetime import date, timedelta
from typing import Literal

#: What a deployment may list in ONCALL_ACCENT.
AccentPack = Literal["winter", "doodles"]
#: What the interface may be told to draw: `winter`, or the day's doodle.
Accent = Literal["winter", "sparkle", "doughnut", "heart", "egg", "flip"]

#: The winter season of a deployment that names no bounds of its own, as
#: inclusive MM-DD: St Nicholas' Day to Epiphany.
WINTER_SEASON = ("12-06", "01-06")

#: Fat Thursday, the last Thursday before Lent.
_FAT_THURSDAY_BEFORE_EASTER = timedelta(days=52)


def easter_sunday(year: int) -> date:
    """Western Easter, by the anonymous Gregorian computus."""
    golden = year % 19
    century, year_of_century = divmod(year, 100)
    leap_centuries, century_rest = divmod(century, 4)
    correction = (8 * century + 13) // 25
    epact = (19 * golden + century - leap_centuries - correction + 15) % 30
    leap_years, year_rest = divmod(year_of_century, 4)
    weekday = (32 + 2 * century_rest + 2 * leap_years - epact - year_rest) % 7
    late = (golden + 11 * epact + 19 * weekday) // 433
    month = (epact + weekday - 7 * late + 90) // 25
    day = (epact + weekday - 7 * late + 33 * month + 19) % 32
    return date(year, month, day)


def in_season(day: date, starts: str, ends: str) -> bool:
    """Whether the day lies within inclusive MM-DD bounds. A season that
    starts later in the year than it ends runs across New Year."""
    today = day.strftime("%m-%d")
    if starts <= ends:
        return starts <= today <= ends
    return today >= starts or today <= ends


def doodle_of(day: date) -> Accent | None:
    """The drawing this day puts on the logo mark, on the seven days that
    have one. A movable feast wins the day it shares with a fixed one."""
    easter = easter_sunday(day.year)
    month_day = (day.month, day.day)
    if month_day in ((12, 31), (1, 1)):
        return "sparkle"
    if day == easter - _FAT_THURSDAY_BEFORE_EASTER:
        return "doughnut"
    if month_day == (2, 14):
        return "heart"
    if easter <= day <= easter + timedelta(days=1):
        return "egg"
    if month_day == (4, 1):
        return "flip"
    return None


def accents_on(day: date, packs: Collection[str], season: tuple[str, str]) -> list[Accent]:
    """What the listed packs draw on this day; `season` bounds `winter` only."""
    active: list[Accent] = []
    if "winter" in packs and in_season(day, *season):
        active.append("winter")
    if "doodles" in packs and (doodle := doodle_of(day)):
        active.append(doodle)
    return active
