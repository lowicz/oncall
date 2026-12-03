"""The rendered notification e-mails: subject, plain text and the HTML twin.

The HTML is written for Outlook 365, whose desktop build renders mail with the
Word engine. `test_the_html_keeps_to_what_outlook_renders` is the list of
constructs that engine drops or mangles, checked against every template, so a
future template cannot quietly pick up a `div` layout or an `rgba()` colour
that looks fine in a browser and falls apart in the one client the team uses.

`tests/snapshots/email_*.html` are complete renderings kept in Git. When a
layout change is intended, regenerate them with
`UPDATE_EMAIL_SNAPSHOTS=1 pytest tests/test_email_templates.py` and review the
diff like any other change to what a reader sees.
"""

import os
import re
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime
from html import escape
from pathlib import Path

import pytest

from oncall.domain.digest import DayDuties, DutyDigest, Gap
from oncall.domain.forwarding.job import ForwardingFailure, ForwardingTarget, Receiver
from oncall.domain.forwarding.models import NumberHandover
from oncall.domain.vocabulary import AssignmentRole
from oncall.i18n import reset_request_language, set_request_language
from oncall.notifications import templates
from oncall.notifications.layout import LOGO_CID, Brand, Tone, status_tag
from oncall.notifications.templates import RenderedEmail, format_day, format_range
from oncall.rules import RuleViolation

SNAPSHOTS = Path(__file__).parent / "snapshots"
HANDOVER_SNAPSHOT = SNAPSHOTS / "email_handover_ended.html"

APP = Brand(name="On-call", subtitle="Zespół wsparcia", url="https://oncall.example.com")
#: A Thursday, so the weekday abbreviation is visibly not the ISO date.
DAY = date(2026, 9, 24)
NEXT = date(2026, 9, 26)
END = date(2026, 10, 21)
SWITCH_URL = "https://centrala.example/przelacz?zespol=a&numer=1"

#: Two overlapping windows of one broken rule, as the rule check reports them;
#: a mail names the rule once, over the days of both.
BROKEN = [
    RuleViolation(
        "three_in_seven",
        "Marek Nowak",
        (date(2026, 9, 21), date(2026, 9, 22), date(2026, 9, 23), DAY),
    ),
    RuleViolation("three_in_seven", "Marek Nowak", (date(2026, 9, 22), date(2026, 9, 23), DAY)),
]
BROKEN_LINE = (
    "Marek Nowak: Więcej niż 3 dyżury on-call w okresie 7 dni. "
    "Dni: 21-09-2026, 22-09-2026, 23-09-2026, 24-09-2026."
)

#: An exchange: Anna's SECONDARY with the 11-19 that travels with it, for
#: Marek's Saturday in return.
EXCHANGE = {
    "service_date": DAY,
    "role": AssignmentRole.secondary,
    "slots": [(DAY, AssignmentRole.secondary), (DAY, AssignmentRole.late_shift)],
    "return_slots": [(NEXT, AssignmentRole.secondary)],
    "app": APP,
}
HANDED_OVER = ForwardingTarget(
    DAY, None, "Anna Kowalska", "+48600600600", Receiver(uuid.uuid4(), "Marek Nowak")
)
HANDOVER = NumberHandover(
    id=uuid.uuid4(),
    day=DAY,
    from_member_id=uuid.uuid4(),
    from_name="Anna Kowalska",
    to_member_id=uuid.uuid4(),
    to_name="Marek Nowak",
    starts_at=datetime(2026, 9, 24, 9, 40, tzinfo=UTC),
    until=datetime(2026, 9, 24, 11, 40, tzinfo=UTC),
)
PEOPLE = {"requester_name": "Anna Kowalska", "replacement_name": "Marek Nowak"}
EXCHANGE_HEADLINE = "czw 24-09-2026 · SECONDARY ⇄ sob 26-09-2026 · SECONDARY"
EXCHANGE_LINES = (
    "Zamiana obejmuje:\n"
    "- czw 24-09-2026 · SECONDARY\n"
    "- czw 24-09-2026 · 11–19\n"
    "- sob 26-09-2026 · SECONDARY (w zamian)\n\n"
)
#: The same eight mails about an exchange.
EXCHANGES: dict[str, Callable[[], RenderedEmail]] = {
    "swap_requested_exchange": lambda: templates.swap_requested(
        **EXCHANGE, requester_name="Anna Kowalska", violations=BROKEN
    ),
    "swap_accepted_exchange": lambda: templates.swap_accepted(
        **EXCHANGE, replacement_name="Marek Nowak"
    ),
    "swap_pending_coordinator_exchange": lambda: templates.swap_pending_coordinator(
        **EXCHANGE, **PEOPLE, violations=[]
    ),
    "swap_rejected_exchange": lambda: templates.swap_rejected(
        **EXCHANGE, **PEOPLE, reason="Nie mogę w sobotę", by_coordinator=False
    ),
    "swap_cancelled_exchange": lambda: templates.swap_cancelled(
        **EXCHANGE, requester_name="Anna Kowalska", reason=None
    ),
    "swap_approved_exchange": lambda: templates.swap_approved(**EXCHANGE, **PEOPLE, violations=[]),
    "swap_recorded_exchange": lambda: templates.swap_recorded(**EXCHANGE, **PEOPLE, violations=[]),
    "swap_recorded_for_coordinator_exchange": lambda: templates.swap_recorded_for_coordinator(
        **EXCHANGE, **PEOPLE, violations=[]
    ),
}

#: Every template, with data that exercises its optional parts.
RENDERINGS: dict[str, Callable[[], RenderedEmail]] = {
    **EXCHANGES,
    "swap_requested_with_its_late_shift": lambda: templates.swap_requested(
        service_date=DAY,
        role=AssignmentRole.secondary,
        slots=[(DAY, AssignmentRole.secondary), (DAY, AssignmentRole.late_shift)],
        requester_name="Anna Kowalska",
        violations=[],
        app=APP,
    ),
    "swap_requested": lambda: templates.swap_requested(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        violations=[],
        app=APP,
    ),
    "swap_requested_breaking_a_rule": lambda: templates.swap_requested(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        violations=BROKEN,
        app=APP,
    ),
    "swap_accepted": lambda: templates.swap_accepted(
        service_date=DAY, role=AssignmentRole.secondary, replacement_name="Marek Nowak", app=APP
    ),
    "swap_pending_coordinator": lambda: templates.swap_pending_coordinator(
        service_date=DAY,
        role=AssignmentRole.secondary,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        violations=[],
        app=APP,
    ),
    "swap_pending_coordinator_breaking_a_rule": lambda: templates.swap_pending_coordinator(
        service_date=DAY,
        role=AssignmentRole.secondary,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        violations=BROKEN,
        app=APP,
    ),
    "swap_rejected": lambda: templates.swap_rejected(
        service_date=DAY,
        role=AssignmentRole.late_shift,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        reason="Nie mogę tego dnia",
        by_coordinator=False,
        app=APP,
    ),
    "swap_rejected_by_coordinator": lambda: templates.swap_rejected(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        reason=None,
        by_coordinator=True,
        app=APP,
    ),
    "swap_cancelled": lambda: templates.swap_cancelled(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        reason="Grafik zastąpiony nową publikacją",
        app=APP,
    ),
    "swap_approved": lambda: templates.swap_approved(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        violations=[],
        app=APP,
    ),
    "swap_approved_breaking_a_rule": lambda: templates.swap_approved(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        violations=BROKEN,
        app=APP,
    ),
    "swap_recorded": lambda: templates.swap_recorded(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        violations=[],
        app=APP,
    ),
    "swap_recorded_breaking_a_rule": lambda: templates.swap_recorded(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        violations=BROKEN,
        app=APP,
    ),
    "swap_recorded_for_coordinator": lambda: templates.swap_recorded_for_coordinator(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name="Anna Kowalska",
        replacement_name="Marek Nowak",
        violations=[],
        app=APP,
    ),
    "swap_recorded_for_coordinator_breaking_a_rule": (
        lambda: templates.swap_recorded_for_coordinator(
            service_date=DAY,
            role=AssignmentRole.primary,
            requester_name="Anna Kowalska",
            replacement_name="Marek Nowak",
            violations=BROKEN,
            app=APP,
        )
    ),
    "schedule_published": lambda: templates.schedule_published(
        name="Październik 2026",
        starts_on=DAY,
        ends_on=END,
        duties=[(DAY, AssignmentRole.secondary), (NEXT, AssignmentRole.late_shift)],
        app=APP,
    ),
    "schedule_published_without_duties": lambda: templates.schedule_published(
        name="Październik 2026", starts_on=DAY, ends_on=END, duties=[], app=APP
    ),
    "availability_duty_conflict": lambda: templates.availability_duty_conflict(
        member_name="Ola Wiśniewska",
        duties=[(DAY, AssignmentRole.primary), (NEXT, AssignmentRole.primary)],
        app=APP,
    ),
    "availability_leave_conflict": lambda: templates.availability_duty_conflict(
        member_name="Ola Wiśniewska",
        duties=[(DAY, AssignmentRole.primary), (NEXT, AssignmentRole.primary)],
        app=APP,
        leave=True,
    ),
    "availability_created_on_behalf": lambda: templates.availability_created_on_behalf(
        coordinator_name="Jan Koordynator",
        kind_label="Nie mogę",
        starts_on=DAY,
        ends_on=NEXT,
        note="Urlop",
        app=APP,
    ),
    "availability_leave_on_behalf": lambda: templates.availability_created_on_behalf(
        coordinator_name="Jan Koordynator",
        kind_label="urlop",
        starts_on=DAY,
        ends_on=NEXT,
        note=None,
        app=APP,
        leave=True,
    ),
    "availability_past_leave_on_behalf": lambda: templates.availability_created_on_behalf(
        coordinator_name="Jan Koordynator",
        kind_label="urlop",
        starts_on=DAY,
        ends_on=NEXT,
        note=None,
        app=APP,
        leave=True,
        after_the_fact=True,
    ),
    "assignment_overridden": lambda: templates.assignment_overridden(
        changes=[(DAY, AssignmentRole.primary, "Anna Kowalska", "Marek Nowak")],
        app=APP,
    ),
    "assignment_overridden_roles": lambda: templates.assignment_overridden(
        changes=[
            (DAY, AssignmentRole.secondary, "Anna Kowalska", "Marek Nowak"),
            (DAY, AssignmentRole.late_shift, "Jan Wiśniewski", "Marek Nowak"),
        ],
        app=APP,
    ),
    "assignments_changed_by_publication": lambda: templates.assignments_changed_by_publication(
        changes=[
            (DAY, AssignmentRole.primary, "Anna Kowalska", "Marek Nowak"),
            (NEXT, AssignmentRole.late_shift, "Marek Nowak", "Ola Wiśniewska"),
        ],
        app=APP,
    ),
    "assignments_overridden_in_batch": lambda: templates.assignments_overridden_in_batch(
        changes=[
            (DAY, AssignmentRole.primary, "Anna Kowalska", "Marek Nowak"),
            (NEXT, AssignmentRole.secondary, "Anna Kowalska", "Ola Wiśniewska"),
        ],
        reason="Odejście z zespołu",
        app=APP,
    ),
    "roles_swapped": lambda: templates.roles_swapped(
        changes=[
            (DAY, AssignmentRole.primary, "Anna Kowalska", "Marek Nowak"),
            (DAY, AssignmentRole.secondary, "Marek Nowak", "Anna Kowalska"),
            (DAY, AssignmentRole.late_shift, "Marek Nowak", "Anna Kowalska"),
        ],
        reason=None,
        app=APP,
    ),
    "roles_swapped_with_reason": lambda: templates.roles_swapped(
        changes=[
            (DAY, AssignmentRole.primary, "Anna Kowalska", "Marek Nowak"),
            (DAY, AssignmentRole.secondary, "Marek Nowak", "Anna Kowalska"),
        ],
        reason="Zamiana uzgodniona po fakcie",
        app=APP,
        automatic=True,
    ),
    "rotation_ahead": lambda: templates.rotation_ahead(
        starts_on=DAY,
        segments=[(AssignmentRole.secondary, END), (AssignmentRole.late_shift, NEXT)],
        app=APP,
    ),
    "rotation_same_day": lambda: templates.rotation_same_day(
        starts_on=DAY, segments=[(AssignmentRole.primary, END)], switch_url=None, app=APP
    ),
    "rotation_same_day_with_switch": lambda: templates.rotation_same_day(
        starts_on=DAY,
        segments=[(AssignmentRole.primary, END)],
        switch_url=SWITCH_URL,
        app=APP,
    ),
    "rotation_same_day_without_primary": lambda: templates.rotation_same_day(
        starts_on=DAY,
        segments=[(AssignmentRole.secondary, END), (AssignmentRole.late_shift, NEXT)],
        switch_url=SWITCH_URL,
        app=APP,
    ),
    "rotation_same_day_switched": lambda: templates.rotation_same_day(
        starts_on=DAY,
        segments=[(AssignmentRole.primary, END)],
        switch_url=SWITCH_URL,
        app=APP,
        switched=templates.NumberSwitched(
            "+48500500500", datetime(2026, 9, 24, 7, 0, 12, tzinfo=UTC)
        ),
    ),
    "assignment_overridden_automatic": lambda: templates.assignment_overridden(
        changes=[(DAY, AssignmentRole.primary, "Anna Kowalska", "Marek Nowak")],
        app=APP,
        automatic=True,
    ),
    "forwarding_failed": lambda: templates.forwarding_failed(
        target=ForwardingTarget(DAY, None, "Anna Kowalska", "+48500500500"),
        cause=ForwardingFailure.password_rotation_failed,
        applied_number="+48600600600",
        applied_at=datetime(2026, 9, 24, 6, 55, tzinfo=UTC),
        switch_url=SWITCH_URL,
        app=APP,
    ),
    "forwarding_recovered": lambda: templates.forwarding_recovered(
        target=ForwardingTarget(DAY, None, "Anna Kowalska", "+48500500500"),
        app=APP,
    ),
    "forwarding_failed_during_a_handover": lambda: templates.forwarding_failed(
        target=HANDED_OVER,
        cause=ForwardingFailure.update_refused,
        applied_number="+48500500500",
        applied_at=datetime(2026, 9, 24, 9, 40, tzinfo=UTC),
        switch_url=None,
        app=APP,
    ),
    "forwarding_recovered_during_a_handover": lambda: templates.forwarding_recovered(
        target=HANDED_OVER, app=APP
    ),
    "handover_ended_by_roster_change": lambda: templates.handover_ended_by_roster_change(
        handover=HANDOVER, primary_name="Jan Wiśniewski", app=APP
    ),
    "handover_ended_without_a_primary": lambda: templates.handover_ended_by_roster_change(
        handover=HANDOVER, primary_name=None, app=APP
    ),
    "duty_digest": lambda: templates.duty_digest(
        DutyDigest(
            days=(
                DayDuties(
                    DAY,
                    (
                        (AssignmentRole.primary, "Anna Kowalska"),
                        (AssignmentRole.secondary, Gap.unstaffed),
                        (AssignmentRole.late_shift, Gap.day_off),
                    ),
                ),
            )
        ),
        app=APP,
    ),
    "duty_digest_of_a_series": lambda: templates.duty_digest(
        DutyDigest(
            days=tuple(
                DayDuties(day, tuple((role, "Anna Kowalska") for role in AssignmentRole))
                for day in (DAY, NEXT)
            )
        ),
        app=APP,
    ),
    "duty_digest_without_a_schedule": lambda: templates.duty_digest(
        DutyDigest(days=(DayDuties(DAY, tuple((role, Gap.unstaffed) for role in AssignmentRole)),)),
        app=APP,
    ),
    "duty_digest_with_leave": lambda: templates.duty_digest(
        DutyDigest(
            days=(
                DayDuties(
                    DAY,
                    (
                        (AssignmentRole.primary, "Anna Kowalska"),
                        (AssignmentRole.secondary, "Marek Nowak"),
                        (AssignmentRole.late_shift, "Marek Nowak"),
                    ),
                    held_on_leave=frozenset({AssignmentRole.secondary, AssignmentRole.late_shift}),
                ),
            ),
            on_leave=(("Marek Nowak", date(2026, 9, 25)),),
            leave_duties=((date(2026, 9, 25), AssignmentRole.primary, "Marek Nowak"),),
        ),
        app=APP,
    ),
    "backup_failed": lambda: templates.backup_failed(
        host="oncall-prod",
        failed_at=datetime(2026, 9, 24, 2, 30),
        step="verify",
        details=["restore test: pg_restore exited 1", "pg_restore: error: <truncated>"],
        app=APP,
    ),
    "backup_alert_test": lambda: templates.backup_failed(
        host="oncall-prod",
        failed_at=datetime(2026, 9, 24, 9, 0),
        step="test",
        details=[],
        app=APP,
        test=True,
    ),
}


@pytest.fixture(params=sorted(RENDERINGS), ids=sorted(RENDERINGS))
def rendered(request) -> RenderedEmail:
    return RENDERINGS[request.param]()


def test_forwarding_mail_masks_every_phone_number() -> None:
    failed = RENDERINGS["forwarding_failed"]()
    recovered = RENDERINGS["forwarding_recovered"]()

    for rendered in (failed, recovered):
        assert "+48500500500" not in rendered.text + rendered.html
        assert "+48 500 *** 500" in rendered.text
        assert "+48 500 *** 500" in rendered.html
    assert "+48600600600" not in failed.text + failed.html
    # WCO's confirmation is stored in UTC and read in Warsaw time.
    assert "+48 600 *** 600; 24-09-2026 08:55" in failed.text
    assert "24-09-2026 08:55" in failed.html
    assert "+48 600 *** 600" in failed.text
    assert templates.masked_phone(None) == "brak"
    assert templates.masked_phone("extension-12") == "numer ukryty"


@pytest.mark.parametrize("switch_url", [SWITCH_URL, None])
def test_the_forwarding_alert_always_links_the_forwarding_screen(switch_url: str | None) -> None:
    failed = templates.forwarding_failed(
        target=ForwardingTarget(DAY, None, "Anna Kowalska", "+48500500500"),
        cause=ForwardingFailure.connection,
        applied_number=None,
        applied_at=None,
        switch_url=switch_url,
        app=APP,
    )

    status = f"{APP.url}/przelaczanie"
    assert failed.text.count(f"Sprawdź przełączanie: {status}") == 1
    assert f'href="{status}"' in failed.html
    if switch_url:
        assert f"Przełącz numer ręcznie: {switch_url}" in failed.text
        assert f'href="{escape(switch_url)}"' in failed.html
    # The instruction comes before the link to the screen it names.
    instruction = "Przełącz numer ręcznie i sprawdź ustawienia przełączania."
    assert failed.html.index(instruction) < failed.html.index(f'href="{status}"')


def test_the_forwarding_alert_without_a_primary_says_brak_once() -> None:
    failed = templates.forwarding_failed(
        target=ForwardingTarget(DAY, None, None, None),
        cause=ForwardingFailure.no_primary,
        applied_number=None,
        applied_at=None,
        switch_url=None,
        app=APP,
    )

    assert "Dyżur PRIMARY: brak.\n" in failed.text


def test_an_alert_during_a_handover_names_who_took_the_number_over() -> None:
    failed = RENDERINGS["forwarding_failed_during_a_handover"]()
    recovered = RENDERINGS["forwarding_recovered_during_a_handover"]()

    assert "Dyżur PRIMARY: Anna Kowalska.\nNumer przejął: Marek Nowak (+48 600 *** 600).\n" in (
        failed.text
    )
    assert "Dyżur PRIMARY: Anna Kowalska, numer przejął: Marek Nowak (+48 600 *** 600)" in (
        recovered.text
    )
    for rendered in (failed, recovered):
        assert "Numer przejął" in rendered.html
        assert "Marek Nowak" in rendered.html


def test_a_handover_ended_by_the_roster_says_where_the_number_went() -> None:
    ended = RENDERINGS["handover_ended_by_roster_change"]()
    nobody = RENDERINGS["handover_ended_without_a_primary"]()

    assert ended.subject == "Przekazanie numeru on-call zakończone przez korektę grafiku"
    assert ended.text.startswith(
        "Przekazanie numeru on-call Anna Kowalska → Marek Nowak zakończyło się, bo korekta "
        "grafiku zmieniła parę dyżurną dnia czw 24-09-2026.\n"
        "Numer on-call wraca do osoby na dyżurze PRIMARY: Jan Wiśniewski.\n"
    )
    assert "nie ma teraz osoby na dyżurze PRIMARY" in nobody.text
    if os.environ.get("UPDATE_EMAIL_SNAPSHOTS"):
        HANDOVER_SNAPSHOT.write_text(ended.html)
    assert ended.html == HANDOVER_SNAPSHOT.read_text(), (
        "The rendered e-mail changed. If that is intended, regenerate the snapshot "
        "with UPDATE_EMAIL_SNAPSHOTS=1 and review the diff."
    )


def test_the_digest_says_who_holds_a_duty_on_leave() -> None:
    """The line of the role, one sentence that asks for the change, who is on
    leave today and the duties of people on leave in the week ahead."""
    digest = RENDERINGS["duty_digest_with_leave"]()

    assert digest.text == (
        "Dziś (czw 24-09-2026) na dyżurze:\n"
        "- PRIMARY: Anna Kowalska\n"
        "- SECONDARY: Marek Nowak (na urlopie, bez zastępstwa)\n"
        "- 11–19: Marek Nowak (na urlopie, bez zastępstwa)\n"
        "\n"
        "Marek Nowak ma dziś SECONDARY i 11–19 i jest na urlopie. Zmień obsadę.\n"
        "\n"
        "Na urlopie: Marek Nowak (do pt 25 wrz).\n"
        "Dyżury osób na urlopie w najbliższych 7 dniach: pt 25 wrz PRIMARY, Marek Nowak.\n"
        "\n"
        "Aktualny grafik: https://oncall.example.com/\n"
    )
    # The plea and both leave lines, each said in the HTML as in the text.
    for line in filter(None, digest.text.splitlines()[5:9]):
        assert escape(line) in digest.html
    assert digest.html.count("(na urlopie, bez zastępstwa)") == 2


def test_dates_read_as_the_screens_print_them() -> None:
    """`frontend/src/lib/dates.ts`: DD-MM-RRRR, the weekday in front of one day."""
    assert format_day(DAY) == "czw 24-09-2026"
    assert format_day(date(2026, 9, 27)) == "niedz 27-09-2026"
    assert format_range(DAY, END) == "24-09-2026 – 21-10-2026"


@pytest.mark.parametrize(
    "name",
    ["swap_requested", "roles_swapped", "assignment_overridden_roles", "duty_digest_with_leave"],
)
def test_the_html_matches_the_snapshot(name: str) -> None:
    html = RENDERINGS[name]().html
    snapshot = SNAPSHOTS / f"email_{name}.html"
    if os.environ.get("UPDATE_EMAIL_SNAPSHOTS"):
        snapshot.write_text(html)
    assert snapshot.exists(), f"missing {snapshot}; run with UPDATE_EMAIL_SNAPSHOTS=1"
    assert html == snapshot.read_text(), (
        "The rendered e-mail changed. If that is intended, regenerate the snapshot "
        "with UPDATE_EMAIL_SNAPSHOTS=1 and review the diff."
    )


def test_the_html_and_the_text_say_the_same_thing(rendered: RenderedEmail) -> None:
    """The HTML is an alternative, not an addition: the link, the date and the
    subject the plain text carries are all in it, and the preview line a
    client shows under the subject is the text's own first line."""
    links = re.findall(r"https://\S+", rendered.text)
    assert links, "every mail leads somewhere"
    for link in links:
        assert f'href="{escape(link)}"' in rendered.html
    assert f"<title>{rendered.subject}</title>" in rendered.html
    assert rendered.text.strip().splitlines()[0] in rendered.html
    assert "24-09-2026" in rendered.text
    assert "24-09-2026" in rendered.html
    # Internal identifiers never reach a reader in either body.
    for body in (rendered.subject, rendered.text, rendered.html):
        assert "late_shift" not in body


def test_the_html_brands_the_mail_like_the_interface(rendered: RenderedEmail) -> None:
    assert "On-call" in rendered.html
    assert "Zespół wsparcia" in rendered.html, "the subtitle, sentence case like `.brand-sub`"
    assert f'<img src="cid:{LOGO_CID}" width="26" height="26"' in rendered.html
    assert "icon.png" not in rendered.html, "the mark travels in the mail, not by URL"
    assert 'alt="" style="display:block;border:0;"' in rendered.html
    assert 'href="https://oncall.example.com"' in rendered.html
    assert "Nie odpowiadaj na nią." in rendered.html
    # The light theme's signal colour, page background and ink.
    for token in ("#2870ED", "#F4F6FA", "#303030"):
        assert token in rendered.html


OUTLOOK_HOSTILE = (
    # Word lays out nothing with these; the layout is tables or it is not there.
    r"display\s*:\s*(flex|grid)",
    r"float\s*:",
    r"position\s*:\s*(absolute|fixed)",
    # No alpha channel, no gradients, no background images.
    r"rgba\(",
    r"hsla?\(",
    r"gradient\(",
    r"background-image",
    r"url\(",
    # Ignored by Word, so the words themselves must already be what is shown.
    r"text-transform",
    # The mark is a sized remote PNG; Word cannot display SVG or data URIs.
    r"<svg",
    r"data:",
    # Lists as tables; Word's own bullets look like Word, not like the interface.
    r"<ul\b",
    r"<ol\b",
    # A web font would be requested and blocked; the fallback stack is the design.
    r"@import",
    r"@font-face",
    r"fonts\.googleapis",
)


def test_the_html_keeps_to_what_outlook_renders(rendered: RenderedEmail) -> None:
    html = rendered.html
    for pattern in OUTLOOK_HOSTILE:
        assert re.search(pattern, html, re.IGNORECASE) is None, pattern
    # Every table is layout, never data, so screen readers skip its structure.
    assert all('role="presentation"' in tag for tag in re.findall(r"<table[^>]*>", html))
    # Word ignores `max-width`; the fixed width it needs is behind the mso guard.
    assert 'width="560"' in html
    assert "<!--[if mso]>" in html
    # Every text cell names its font, since Word does not inherit it reliably.
    for cell in re.findall(r"<td[^>]*>\s*[^<\s]", html):
        assert "font-family" in cell, cell


def test_data_is_escaped_in_the_html() -> None:
    hostile = 'Anna <script>alert("x")</script> & Co'
    rendered = templates.swap_rejected(
        service_date=DAY,
        role=AssignmentRole.primary,
        requester_name=hostile,
        replacement_name="Marek Nowak",
        reason='<img src=x onerror="alert(1)">',
        by_coordinator=False,
        app=Brand(name='On-call "<b>"', subtitle="<i>", url="https://oncall.example.com"),
    )
    assert "<script>" not in rendered.html
    assert re.findall(r"<img[^>]*>", rendered.html) == [
        f'<img src="cid:{LOGO_CID}" width="26" height="26" alt="" style="display:block;border:0;">'
    ]
    assert "&lt;script&gt;" in rendered.html
    assert "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;" in rendered.html
    assert "On-call &quot;&lt;b&gt;&quot;" in rendered.html
    # The plain text is not markup and is left as the reader wrote it.
    assert hostile in rendered.text


def test_the_recorded_swap_asks_nobody_for_a_decision() -> None:
    """With the approval switched off, the coordinator's copy is for their
    information: it names the swap as already in force and never as pending."""
    for rendered in (RENDERINGS["swap_recorded"](), RENDERINGS["swap_recorded_for_coordinator"]()):
        for body in (rendered.subject, rendered.text, rendered.html):
            assert "zatwierdzenia" not in body.lower() or "nie wymaga" in body.lower()
            assert "Oczekuje na koordynatora" not in body
            assert "Podejmij decyzję" not in body
            assert "Do zatwierdzenia" not in body
    fyi = RENDERINGS["swap_recorded_for_coordinator"]()
    assert fyi.subject.startswith("Do wiadomości:")
    assert "tylko informacyjna" in fyi.text
    assert "tylko informacyjna" in fyi.html


def test_a_swap_that_breaks_a_hard_rule_names_it_in_the_mails_about_it() -> None:
    """Once per person and rule, with the days of every overlapping window,
    in the plain text and as a fact row; the ordinary swap says nothing."""
    for name in (
        "swap_requested",
        "swap_pending_coordinator",
        "swap_approved",
        "swap_recorded",
        "swap_recorded_for_coordinator",
    ):
        breaking = RENDERINGS[f"{name}_breaking_a_rule"]()
        assert f"Zamiana łamie reguły grafiku:\n- {BROKEN_LINE}\n\n" in breaking.text, name
        assert breaking.html.count(">Łamie regułę<") == 1, name
        assert BROKEN_LINE in breaking.html, name
        # The preview line stays the sentence the mail opens with.
        assert not breaking.text.startswith("Zamiana łamie"), name

        ordinary = RENDERINGS[name]()
        assert "łamie reguł" not in ordinary.text.lower(), name
        assert "Łamie regułę" not in ordinary.html, name


@pytest.mark.parametrize("name", sorted(EXCHANGES))
def test_every_mail_about_an_exchange_names_both_directions(name) -> None:
    """The subject carries both duties, the text lists every slot with the
    ones taken in return marked, and the HTML repeats both as a fact row and
    a slot list."""
    rendered = EXCHANGES[name]()

    assert rendered.subject.endswith(EXCHANGE_HEADLINE)
    assert rendered.text.count(EXCHANGE_LINES) == 1
    assert rendered.html.count("Zamiana obejmuje") == 1
    assert rendered.html.count(">W zamian<") == 1
    assert rendered.html.count(">w zamian<") == 1


def test_the_number_reminder_names_both_days_of_an_exchange() -> None:
    reminder = "Pamiętaj o przełączeniu numeru on-call: czw 24-09-2026 i sob 26-09-2026."
    for name in ("swap_approved_exchange", "swap_recorded_exchange"):
        rendered = EXCHANGES[name]()
        assert reminder in rendered.text and reminder in rendered.html, name
    assert "Pamiętaj o przełączeniu numeru on-call.\n" in RENDERINGS["swap_approved"]().text


def test_the_number_reminder_names_only_the_days_an_oncall_role_moves() -> None:
    """11-19 is not an on-call duty: handing the shift over alone, or for
    another 11-19, switches no number, and an exchange of it for a duty names
    that duty's day only."""
    late_shift = {
        "service_date": DAY,
        "role": AssignmentRole.late_shift,
        "slots": [(DAY, AssignmentRole.late_shift)],
        "app": APP,
        **PEOPLE,
        "violations": [],
    }
    reminder = "Pamiętaj o przełączeniu numeru on-call: sob 26-09-2026."
    for render in (templates.swap_approved, templates.swap_recorded):
        for alone in (
            render(**late_shift),
            render(**late_shift, return_slots=[(NEXT, AssignmentRole.late_shift)]),
        ):
            assert "numeru on-call" not in alone.text and "numeru on-call" not in alone.html
        exchanged = render(**late_shift, return_slots=[(NEXT, AssignmentRole.secondary)])
        assert reminder in exchanged.text and reminder in exchanged.html


def test_a_swap_lists_its_slots_once_more_than_one_moves() -> None:
    """The 11-19 that travels with a role is named, where the mail used to
    show the one slot the request was filed for. A swap of a single slot has
    nothing to add to its first sentence."""
    coupled = RENDERINGS["swap_requested_with_its_late_shift"]()
    assert coupled.subject == "Prośba o zamianę: czw 24-09-2026 · SECONDARY"
    assert (
        "Zamiana obejmuje:\n- czw 24-09-2026 · SECONDARY\n- czw 24-09-2026 · 11–19\n\n"
        in coupled.text
    )
    assert "Zamiana obejmuje" in coupled.html and "W zamian" not in coupled.html

    single = templates.swap_requested(
        service_date=DAY,
        role=AssignmentRole.primary,
        slots=[(DAY, AssignmentRole.primary)],
        requester_name="Anna Kowalska",
        violations=[],
        app=APP,
    )
    assert single == RENDERINGS["swap_requested"]()


def test_a_broken_rule_is_named_in_polish_whatever_language_asked_for_the_swap() -> None:
    """A mail is sent, not answered: the request that causes it may be in
    English, the recipient reads Polish."""
    token = set_request_language("en")
    try:
        rendered = RENDERINGS["swap_requested_breaking_a_rule"]()
    finally:
        reset_request_language(token)
    assert BROKEN_LINE in rendered.text
    assert "More than" not in rendered.text + rendered.html


def test_a_mail_about_a_past_leave_sends_the_member_to_a_coordinator_only() -> None:
    past = RENDERINGS["availability_past_leave_on_behalf"]()
    ahead = RENDERINGS["availability_leave_on_behalf"]()

    for body in (past.text, past.html):
        assert "Jeśli to się nie zgadza, skontaktuj się z koordynatorem." in body
        assert "usuń wpis" not in body
    for body in (ahead.text, ahead.html):
        assert "usuń wpis albo skontaktuj się z koordynatorem" in body
    assert ahead.text.endswith(
        "\n\nJeśli to nie zgadza się z Twoimi planami, otwórz „Moja dostępność” i usuń wpis "
        f"albo skontaktuj się z koordynatorem: {APP.url}/#moje\n"
    )


def test_the_coordinator_copy_wraps_the_accepted_mail() -> None:
    accepted = RENDERINGS["swap_accepted"]()
    pending = RENDERINGS["swap_pending_coordinator"]()
    assert pending.subject == f"Do zatwierdzenia: {accepted.subject}"
    assert pending.text.startswith(
        "Anna Kowalska i Marek Nowak uzgodnili zamianę. "
        "Otwórz zakładkę Zamiany, aby podjąć decyzję.\n\n"
    )
    assert pending.text.endswith(accepted.text)
    assert "Podejmij decyzję" in pending.html


def test_a_published_schedule_lists_only_the_given_duties() -> None:
    with_duties = RENDERINGS["schedule_published"]()
    assert (
        "Twoje dyżury w tym grafiku:\n- czw 24-09-2026 · SECONDARY\n- sob 26-09-2026 · 11–19"
        in with_duties.text
    )
    assert "Twoje dyżury w tym grafiku" in with_duties.html
    assert with_duties.html.count(">SECONDARY<") == 1
    assert with_duties.html.count(">11–19<") == 1
    assert ">PRIMARY<" not in with_duties.html

    without = RENDERINGS["schedule_published_without_duties"]()
    assert "W tym grafiku nie masz żadnych dyżurów." in without.text
    assert "W tym grafiku nie masz żadnych dyżurów." in without.html
    assert "Twoje dyżury" not in without.html


def test_a_batch_correction_lists_every_change_with_its_reason() -> None:
    rendered = RENDERINGS["assignments_overridden_in_batch"]()
    assert rendered.subject == "Zmiana przydziałów: korekta koordynatora (2)"
    assert (
        "Koordynator zmienił następujące przydziały:\n"
        "- czw 24-09-2026 · PRIMARY: Marek Nowak (poprzednio: Anna Kowalska)\n"
        "- sob 26-09-2026 · SECONDARY: Ola Wiśniewska (poprzednio: Anna Kowalska)\n"
        "Powód: Odejście z zespołu\n"
    ) in rendered.text
    assert rendered.html.count("(poprzednio: Anna Kowalska)") == 2
    assert "Odejście z zespołu" in rendered.html
    assert ">PRIMARY<" in rendered.html and ">SECONDARY<" in rendered.html


def test_a_role_swap_reads_as_one_decision_about_two_people() -> None:
    rendered = RENDERINGS["roles_swapped"]()
    assert rendered.subject == (
        "Zamiana ról czw 24-09-2026: Marek Nowak PRIMARY, Anna Kowalska SECONDARY i 11–19"
    )
    assert rendered.text.startswith(
        "Koordynator zamienił role dnia czw 24-09-2026: "
        "Marek Nowak PRIMARY, Anna Kowalska SECONDARY i 11–19.\n"
        "- czw 24-09-2026 · PRIMARY: Marek Nowak (poprzednio: Anna Kowalska)\n"
    )
    assert "Powód" not in rendered.text and "Powód" not in rendered.html
    assert "Pamiętaj o przełączeniu numeru on-call." in rendered.text

    explained = RENDERINGS["roles_swapped_with_reason"]()
    assert "Powód: Zamiana uzgodniona po fakcie\n" in explained.text
    assert "Zamiana uzgodniona po fakcie" in explained.html
    assert "Numer on-call przełącza się automatycznie" in explained.text


def test_status_pill_dot_uses_the_light_theme_dot_colour() -> None:
    """The dot carries the meaning, so it is the light theme's `--*-dot`
    (`--act` for `sig`), not the pill's text colour: `frontend/src/tokens.css`."""
    dots = {
        Tone.ok: "#017632",
        Tone.warn: "#D25200",
        Tone.bad: "#BC3B51",
        Tone.sig: "#2870ED",
    }
    for tone, dot in dots.items():
        html = status_tag("Status", tone)
        assert f'color:{dot};" aria-hidden="true">&#9679;' in html, tone
    # The cancelled swap is the reachable warn pill; its dot is not the text
    # colour (#B84800), which no dot should carry.
    cancelled = RENDERINGS["swap_cancelled"]().html
    assert 'color:#D25200;" aria-hidden="true">&#9679;' in cancelled
    assert 'color:#B84800;" aria-hidden="true">&#9679;' not in cancelled


def test_optional_reasons_appear_only_when_given() -> None:
    with_reason = RENDERINGS["swap_rejected"]()
    assert "Powód: Nie mogę tego dnia\n" in with_reason.text
    assert ">Powód<" in with_reason.html
    assert "Nie mogę tego dnia" in with_reason.html

    without = RENDERINGS["swap_rejected_by_coordinator"]()
    assert "Powód" not in without.text
    assert "Powód" not in without.html
    assert "koordynator" in without.text


def test_a_rotation_notice_names_each_role_with_the_last_day_of_its_segment() -> None:
    rendered = RENDERINGS["rotation_ahead"]()
    assert rendered.subject == "Zapowiedź dyżuru: czw 24-09-2026 · SECONDARY, 11–19"
    assert rendered.text == (
        "W dniu czw 24-09-2026 zaczynasz dyżury:\n"
        "- czw 24-09-2026 · SECONDARY · ostatni dzień: śr 21-10-2026\n"
        "- czw 24-09-2026 · 11–19 · ostatni dzień: sob 26-09-2026\n"
        "\n"
        "Moje dyżury: https://oncall.example.com/moje\n"
    )
    assert rendered.html.count("ostatni dzień: ") == 2
    for shown in (">SECONDARY<", ">11–19<", "śr 21-10-2026", "sob 26-09-2026"):
        assert shown in rendered.html
    # Switching the number belongs to the first day's notice, not this one.
    assert "numer" not in rendered.text.lower()


def test_the_first_day_of_primary_asks_for_the_switch() -> None:
    rendered = RENDERINGS["rotation_same_day"]()
    assert rendered.subject == "Dziś zaczynasz dyżur: czw 24-09-2026 · PRIMARY"
    assert rendered.text == (
        "Dziś (czw 24-09-2026) zaczynasz dyżur:\n"
        "- czw 24-09-2026 · PRIMARY · ostatni dzień: śr 21-10-2026\n"
        "\n"
        "Pamiętaj o przełączeniu numeru on-call.\n"
        "Moje dyżury: https://oncall.example.com/moje\n"
    )
    assert "Pamiętaj o przełączeniu numeru on-call." in rendered.html
    assert "Przełącz numer" not in rendered.html


def test_the_switch_link_leads_the_first_day_of_primary() -> None:
    rendered = RENDERINGS["rotation_same_day_with_switch"]()
    # The switch is the one thing to do; it takes the place of the schedule link.
    assert rendered.text.endswith(
        f"\n\nPamiętaj o przełączeniu numeru on-call.\nPrzełącz numer on-call: {SWITCH_URL}\n"
    )
    escaped = "https://centrala.example/przelacz?zespol=a&amp;numer=1"
    # The button and the address under it; the unescaped `&` never reaches markup.
    assert rendered.html.count(f'href="{escaped}"') == 2
    assert ">Przełącz numer on-call</a>" in rendered.html
    assert SWITCH_URL not in rendered.html
    assert "/moje" not in rendered.html


def test_the_switch_link_is_only_for_primary() -> None:
    rendered = RENDERINGS["rotation_same_day_without_primary"]()
    assert rendered.subject == "Dziś zaczynasz dyżury: czw 24-09-2026 · SECONDARY, 11–19"
    for body in (rendered.text, rendered.html):
        assert "centrala.example" not in body
        assert "numeru on-call" not in body
    assert ">Moje dyżury</a>" in rendered.html


def test_the_first_day_of_primary_confirms_the_switch_the_worker_made() -> None:
    rendered = RENDERINGS["rotation_same_day_switched"]()
    assert rendered.subject == "Dziś zaczynasz dyżur: czw 24-09-2026 · PRIMARY"
    assert rendered.text == (
        "Dziś (czw 24-09-2026) zaczynasz dyżur:\n"
        "- czw 24-09-2026 · PRIMARY · ostatni dzień: śr 21-10-2026\n"
        "\n"
        "Numer on-call został przełączony na Twój telefon +48 500 *** 500 o 09:00. "
        "Jeśli połączenia nie docierają, skontaktuj się z koordynatorem.\n"
        "Moje dyżury: https://oncall.example.com/moje\n"
    )
    # Confirmed in the interface's ok colour, the number masked as in every
    # mail about it, and no switch left to ask for.
    assert "został przełączony na Twój telefon +48 500 *** 500 o 09:00." in rendered.html
    assert "border-left:3px solid #017632" in rendered.html
    for body in (rendered.text, rendered.html):
        assert "+48500500500" not in body
        assert "Pamiętaj" not in body
        assert "Przełącz numer" not in body
        assert "centrala.example" not in body


def test_a_correction_in_automatic_mode_says_the_number_switches_itself() -> None:
    rendered = RENDERINGS["assignment_overridden_automatic"]()
    promise = (
        "Numer on-call przełącza się automatycznie; osoba obejmująca dyżur "
        "dostaje zwykłe przypomnienie z pierwszego dnia dyżuru."
    )
    assert f"\n{promise}\n" in rendered.text
    assert promise in rendered.html
    assert "Pamiętaj" not in rendered.text
    assert "Pamiętaj o przełączeniu numeru on-call." in RENDERINGS["assignment_overridden"]().text


def test_a_hostile_switch_url_stays_an_attribute() -> None:
    rendered = templates.rotation_same_day(
        starts_on=DAY,
        segments=[(AssignmentRole.primary, END)],
        switch_url='https://x.example/"><script>alert(1)</script>',
        app=APP,
    )
    assert "<script>" not in rendered.html
    assert 'href="https://x.example/&quot;&gt;&lt;script&gt;' in rendered.html
