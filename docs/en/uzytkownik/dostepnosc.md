# My duties and availability

The **My duties** screen (`/moje`) answers a team member's three questions, in this
order: when am I on duty, what have I filed, how do I compare with the team.
The title of the screen is “My duties”, and under it: who, in which account
role, how many duties in the last 90 days and when the next one is. On the
right are two actions: **ICS subscription** and **Request a swap…**
(opens Swaps with your nearest duty already selected).

On a wide screen the left column holds the duties and the availability
calendar, the right one the points, the swaps that involve you and your phone.
On a phone the sections follow one another: duties, points with the **File
availability** button, calendar, swaps, phone.

## Upcoming duties

The list of duties in the next 60 days, one row per day: the day and the role
(two roles on the same day are in one row, for example `SECONDARY + 11–19`),
and underneath the coverage window, the rate (`1X` or `2X`) and who else is
on duty that day (`Secondary: Marek`). A duty under way today is highlighted and has a
**Details** button (opens that day on the Schedule); every other one has a
**Request a swap…** button, which opens the Swaps screen with that duty already selected.
A day that collides with a filed “Unavailable” or “Leave” has an amber edge and the note
**clash**; clicking it scrolls to the availability calendar opened on that
day's month. The **Schedule** link in the section
header opens the matrix with your row highlighted.

## My availability

Availability is filed **on the month calendar**, without a form with dates.
The section header has the month's name as the calendar's heading, with
arrows that change the month on either side. On a phone the month row stays
pinned under the top bar while you scroll the calendar. Above the calendar you
choose how you mark (**Mark as**): **unavailable**, **leave**, **prefer not** or
**willing**; the sentence under the switch says what the chosen mode means.
Next to it are the eraser (**Eraser (removes the day's
entry)**), a fifth marking mode, and the **Reason for the next entries** field
(**Note for the leave** when the mode is leave): first you choose what and why, then you
mark the days. Changing the mode empties the field, so the text of one entry
never lands on another. The month is part of the page address (`/moje?miesiac=2026-10`),
so refreshing the page keeps the same calendar.

- Clicking a day saves that one day with the chosen mode.
- Dragging across days saves the whole range; on a computer, Shift+click
  closes the range from the last saved day.
- On a phone dragging scrolls the page, so a range is marked with two taps:
  the first starts the range (a “Range: from 12 Oct” frame with a **Cancel**
  button appears under the calendar), the second closes and saves it. One day
  is two taps on the same day.
- From the keyboard the calendar is a single Tab stop. The arrow keys move
  between days (up and down by a week), Home and End to the start and end of
  the week, PageUp and PageDown change the month (to the same day or the last
  day of a shorter month), and Enter or Space save the day with the chosen mode; with Shift
  they close the range from the last saved day.
- The eraser removes the entry from the selected days. If the entry
  covered more days, the rest remain.
- Saving is immediate; one message confirms the whole range, for example
  “Saved: 12 – 16 Oct “unavailable”” with the reason under it (“reason:
  training”, or “note: trip” for a leave) when one was given. When the save replaced an entry of another
  kind, the message says so (“Replaced: “prefer not” 14 Oct”).
- The message has an **Undo** button, active for 10 seconds; a bar along the
  bottom of the message shows how much of that time is left. Undo returns the
  marked days to how they were before the save: the entries that were there
  come back on those days, with their mode, reason or note, and author, and days
  outside the selection stay as they are. The e-mails about the save (to the
  person a coordinator saves for, and to coordinators about a duty) go out
  only once the Undo window closes, and not at all after an Undo. If Undo
  fails, the message
  says so and **Undo** can be clicked again.

Under the calendar there is one sentence about the gestures and a **Legend**
link that explains the dot, the outline and the letters. Days already filed
carry the colour of the mode and a letter (`N` - unavailable, `L` - leave,
`W` - prefer not, `C` - willing), and a leave day a line along its bottom
edge too; a day with a reason or a note for a leave has a small note icon in its corner,
and the text itself is shown when you hover over the day; on a phone the
first tap on such a day shows it in the “Range: from…” frame. A dot in the
corner of a day is your duty. Past days cannot be selected, and the sentence
under the calendar says why: “Days that have passed are corrected by a
coordinator.” The one exception is a
[leave added after the fact](#leave-added-after-the-fact) by a coordinator or
an administrator.

If “unavailable” or “leave” lands on a day with a duty, the day gets an
outline and, once saved, a frame appears under the calendar, for example “You
have duties during your leave: 7, 10 and 11 Dec”. The entry does not take the
duty away: it stays yours until someone takes it over, and the coordinators
get an e-mail about it. The frame has a row for each such day: the date, the
roles and a **Request a swap…** button, which opens the Swaps screen with
that duty already chosen; when a request for that day is already waiting, its
state stands there instead (“request sent: Anna Kowalska, pending”). A request
for one of the day's two roles names that role, and the button stays for the
other. When the
nearest such duty is today or tomorrow, the frame is red and tells you to call
the coordinator. The frame covers every upcoming collision in the month shown
and disappears when there is none.

Leave covers the marked days only. After saving a leave that ends on a Friday
or starts on a Monday, a hint under the calendar says “The weekend 12 – 13 Dec
is not covered by the leave”, because the generator may assign a duty then.
The **Add the weekend to the leave** button extends the leave by those two
days.

Leave and “unavailable” are always saved, also when they leave a role with
too few people. If on some day a role you are eligible for is left with
exactly as many people as needed, or fewer, a notice under the calendar says
so, for example “10 – 11 Dec: Marek Nowak is on leave too. That leaves 2
people for PRIMARY and SECONDARY, with no reserve. Coordinators see this in
the schedule.” For days whose schedule is not laid out yet, the notice says
how many people the generator will have. There is nothing you have to do:
the coordinators have those days on the Now and Schedule screens. How the
application counts people is described in
[Risks in the range](dyzury.md#risks-in-the-range).

### What each mode means

- **Unavailable** - a **hard** rule. The generator will not assign you a duty
  in this range. Use it when you are at work but will not take a duty, for
  example a busy afternoon.
- **Leave** - the same **hard** rule. Use it when you are away from work the
  whole day, whatever the reason. The team sees the leave in the schedule as a
  band along your row and in the **Leave** panel on the Now screen; the
  application asks for no reason and runs no approval of leave.
- **Prefer not** - a **soft** preference. The generator will avoid these days,
  but may assign them if the schedule cannot be staffed otherwise or if it
  would cost too much equal share.
- **Willing** - a soft preference the other way round.

The strength of the soft preferences depends on the “Team preferences” weight
in the generator settings. They are not a promise.

### Privacy of the reason

The reason and the note for a leave are seen only by: you, coordinators and administrators. Other team
members see in the matrix and in the day panel what you reported
(“Unavailable”, “Leave”, “Prefer not” or “Willing”), but not the reason or the note, and cannot
change it. Viewer accounts do not see availability at all. Do not write
health reasons in the note for a leave.

## Filing on behalf of another person

A coordinator and an administrator have a **Person** field in the section
header. Once someone is picked, the calendar shows that person's availability
and saves entries on their behalf (the person picked is in the page address
too, as `osoba=`):

- the person gets a notification about it,
- they can remove the entry from days that have not passed,
- the operation goes to the audit as “Availability filed (on behalf)”.

If “unavailable” or “leave” lands on that person's duty, the frame under the
calendar says so by name, for example “Beata Lis has a duty during the leave:
9 Mar”. Instead of **Request a swap…** each row has a **Show day** button, which opens that day in the schedule, where
the cover can be changed.

If your own account is not in the rotation, picking a person is mandatory -
until you do, the section shows the prompt “Pick a person” instead of the
calendar; the other sections of the screen are absent then.

### Leave added after the fact

A coordinator and an administrator can add a leave on days that have passed,
and remove one from there, at most 12 months back, which is as far as the
[fairness](../produkt/sprawiedliwosc.md) window reaches. In the **leave** mode
past days can be selected; with the eraser only those past days that hold a
leave are open. In the other modes past days stay closed and a range starts
today at the earliest, with Shift and on a phone too. A sentence under
the calendar says so: “Leave can also be added, or removed with the eraser,
for past days, up to 12 months back. Other entries only from today.” A
coordinator can correct another person's leave this way, or their own.

- After the save a frame under the calendar says what changes: “This changes
  this person's expected share in the 12-month window.” Leave days, like
  “unavailable” days, lower the expected share in the fairness report and in
  the next generation.
- A day on which the person has a served duty cannot be marked as leave. The
  application then refuses the whole save and names the first such day, for
  example “18-11-2026: a duty was served on this day (PRIMARY). Leave cannot
  be added here. Correct who held this day in the schedule first.”
- No e-mail about a conflict with a duty is sent for days that have passed.
  The person whose leave was added gets a notification about an entry made on
  their behalf, which asks them to contact a coordinator if it is not right.
- The team sees such a leave in the day panel of the Schedule with the tag
  “added after the fact · Anna Kowalska, 2 Dec”: who wrote it and when. The
  tag comes from the entry itself, so it stays even after the audit entries
  expire. In the audit the operation carries the words “dopisany po fakcie”.
- A mistake is undone with the **Undo** button in the save message, for 10
  seconds, and with the eraser after that. The eraser takes only leave off
  days that have passed: a selection that also covers other entries leaves
  them unchanged on those days. Removing a leave changes the expected share
  too, which the message says. The person the leave concerns cannot correct
  days that have passed themself.

## When to file

Availability affects the schedule only when it exists **before** the draft
covering those days is generated. Filing after publication does not change
the schedule by itself - you then have to use a [swap](zamiany.md). This
holds for leave too: filed on a day with a duty, it leaves the duty with you
until someone takes it over or a coordinator changes the staffing.

## My points

One number: your deviation from your fair share of points over the last 12
months (for example `+0.5`), under it a two-way bar and the verdict
(**Within limits** or **Outside limits**) with one sentence such as “You have
0.5 pts more than your fair share” and the norm. The table of months shows points, the number of duties
and weekend days; the **12 months** / **This month** switch narrows the list (this month is in
the page address as `okres=miesiac`).
The **Full fairness report** link leads to the screen with the whole team -
how points are counted is described in
[Fairness](../produkt/sprawiedliwosc.md).

## Swaps

A summary of the swaps you take part in: who hands over to whom, the day and
role, and underneath, whom the swap is waiting for. A request addressed to you
has a **Decide** button, which opens the “To me” inbox on the Swaps screen;
**All** opens the whole screen.

## My phone

The **My phone** section shows the number stored on your account - the one
signed-in people see on the “On duty now” strip and on the on-call card. Type
the number in any form (`600 100 200`, `48600100200`, `+48 600-100-200`) and
click **Save number**: the application stores it as `+48` and nine digits and
shows that form in the field. A foreign number is not accepted - the field
says “Fix the number”, and a person in the rotation without a number sees
“Required for people in the rotation”. Both messages appear only once you
leave the field or save, not while you type. An empty field removes the
number.

With directory sign-in (LDAP / Active Directory) an administrator can turn on
reading the number from the directory: it fills an empty field only, so a
number typed here or by an administrator stays, even when the directory knows
a different one. Whoever wants the directory's number back types it.

## ICS subscription

The **ICS subscription** button (with a link icon, because it downloads no file) opens a panel with addresses that show
**only your duties**.

1. Enter a **Subscription name** (for example “phone”) and click
   “Create ICS address”.
2. Copy the address with the copy button - the address is shown only once.
3. Add it in your calendar application as a subscription to an internet
   address.

Duties appear as all-day events. Corrections and approved swaps arrive as
**updates of existing entries**, not as new ones.

An address can be revoked at any time with the **Revoke** button. Once
confirmed, it stops working immediately and cannot be restored - a new one has
to be created. The **Show revoked** switch under the list also shows addresses
already revoked.
