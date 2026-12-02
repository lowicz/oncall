import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AssignmentRole, CalendarData, api } from '../api'
import { ALL_ROLES, availabilityDutyConflicts } from '../lib/calendar'
import { addDays, formatDayShort, formatWeekdayRange, warsawDate } from '../lib/dates'
import { roleLabels } from '../lib/labels'
import { useMessages } from '../i18n'
import { AvailabilityMark, Button, ErrorState, LinkButton, List, ListRow, Skeleton, Tag } from '../ui'

/** How far ahead the panel reads, counted from today. */
const DAYS_AHEAD = 30
/** The leaves listed before "show all". */
const VISIBLE_LEAVES = 5

interface Leave {
  member_id: string
  name: string
  /** The whole leave, which may have begun before today or end after the days read. */
  starts_on: string
  ends_on: string
  working_days: number
  /** The person's duties on days of the leave, among the days read, earliest first. */
  duties: Array<{ service_date: string; role: AssignmentRole }>
}

/**
 * The leaves of the days read, one per person and stretch: entries that touch
 * (painted in two strokes, or with different notes) are one leave, entries a
 * weekend apart are two, because the weekend between them is open to a duty.
 * Leaves that run today come first, earliest end first, then the coming ones
 * by start; inside each group a leave with duties nobody took over leads, so
 * the cut after a few rows never hides one.
 */
function leavesOf(data: CalendarData, today: string, unknownPerson: string): Leave[] {
  const names = new Map(data.members.map((member) => [member.id, member.display_name]))
  const leaves: Leave[] = []
  const entries = data.availability
    .filter((entry) => entry.kind === 'leave')
    .sort((a, b) => `${a.member_id}|${a.entry_starts_on}`.localeCompare(`${b.member_id}|${b.entry_starts_on}`))
  for (const entry of entries) {
    const last = leaves.at(-1)
    if (last?.member_id === entry.member_id && addDays(last.ends_on, 1) === entry.entry_starts_on) {
      last.ends_on = entry.entry_ends_on
      last.working_days += entry.entry_working_days
    } else {
      leaves.push({
        member_id: entry.member_id,
        name: names.get(entry.member_id) ?? unknownPerson,
        starts_on: entry.entry_starts_on,
        ends_on: entry.entry_ends_on,
        working_days: entry.entry_working_days,
        duties: [],
      })
    }
  }
  const conflicts = availabilityDutyConflicts(data)
    .filter((conflict) => conflict.kind === 'leave')
    .sort((a, b) => a.service_date.localeCompare(b.service_date))
  for (const leave of leaves) {
    leave.duties = conflicts.filter((conflict) => conflict.member_id === leave.member_id
      && leave.starts_on <= conflict.service_date && conflict.service_date <= leave.ends_on)
  }
  const order = (leave: Leave) => {
    const running = leave.starts_on <= today
    return `${running ? 0 : 1}|${leave.duties.length > 0 ? 0 : 1}|${running ? leave.ends_on : leave.starts_on}|${leave.name}`
  }
  return leaves.sort((a, b) => order(a).localeCompare(order(b)))
}

/**
 * Who of the team is on leave today and in the next 30 days, under the
 * schedule on "Teraz". The first row answers today; then one row per leave
 * with its whole dates, its working days, and the duties inside it that
 * nobody took over, with the way to the first of them. It reads the calendar
 * on its own, so the rest of the screen never waits for it, and it shows only
 * what the calendar gives the reader: leave as a kind, never a note.
 */
export function LeavePanel() {
  const { duty: { leaves: t }, generator: { drafts }, mine, schedule } = useMessages()
  const today = warsawDate()
  const until = addDays(today, DAYS_AHEAD)
  const calendar = useQuery({ queryKey: ['calendar', today, until], queryFn: () => api.calendar(today, until) })
  const [showAll, setShowAll] = useState(false)
  const headingId = useId()
  const leaves = calendar.data ? leavesOf(calendar.data, today, schedule.unknownPerson) : []
  const onLeaveToday = leaves.filter((leave) => leave.starts_on <= today).map((leave) => {
    const roles = ALL_ROLES.filter((role) => leave.duties.some((duty) => duty.service_date === today && duty.role === role))
    return t.person(leave.name, formatDayShort(leave.ends_on), schedule.staffChange.roleList(roles.map((role) => roleLabels()[role])))
  })
  return (
    <section className="panel leaves" aria-labelledby={headingId} aria-busy={calendar.isLoading || undefined}>
      <h2 className="list-h" id={headingId}>{t.heading} <span className="leaves-window">· {t.window}</span></h2>
      {calendar.isLoading && (
        <div className="sk-block" role="status" aria-label={t.loading}>
          <Skeleton height={21} width="min(280px, 100%)" />
          <Skeleton height={21} width="min(360px, 100%)" />
        </div>
      )}
      {calendar.error && <ErrorState error={calendar.error} onRetry={() => calendar.refetch()} />}
      {calendar.data && (
        <List>
          {leaves.length === 0
            ? <ListRow><span className="muted small">{t.empty}</span></ListRow>
            : <ListRow><b>{onLeaveToday.length > 0 ? t.today(onLeaveToday) : t.todayNobody}</b></ListRow>}
          {(showAll ? leaves : leaves.slice(0, VISIBLE_LEAVES)).map((leave) => {
            const [first] = leave.duties
            return (
              <ListRow
                key={`${leave.member_id}|${leave.starts_on}`}
                aside={(leave.starts_on <= today || first) && (
                  <>
                    {leave.starts_on <= today && <Tag tone="sig">{mine.duties.ongoing}</Tag>}
                    {first && <Tag tone="bad">{t.uncovered(leave.duties.length)}</Tag>}
                    {first && (
                      <LinkButton size="sm" to={`/grafik?dzien=${first.service_date}`} aria-label={t.showCollisionOf(leave.name, formatDayShort(first.service_date))}>
                        {t.showCollision}
                      </LinkButton>
                    )}
                  </>
                )}
              >
                <b className="leaves-name"><AvailabilityMark kind="leave" /> {leave.name}</b>
                <small>{t.when(formatWeekdayRange(leave.starts_on, leave.ends_on), leave.working_days)}</small>
              </ListRow>
            )
          })}
          {leaves.length > VISIBLE_LEAVES && (
            <div className="list-row row-center">
              <Button size="sm" variant="ghost" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                {showAll ? drafts.showFewer : drafts.showAll(leaves.length)}
              </Button>
            </div>
          )}
        </List>
      )}
    </section>
  )
}
