import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarData, api } from '../api'
import { ALL_ROLES } from '../lib/calendar'
import { addDays, formatDayShort, formatWeekdayRange, warsawDate } from '../lib/dates'
import { roleLabels } from '../lib/labels'
import { useMessages } from '../i18n'
import { AvailabilityMark, Button, ErrorState, LinkButton, List, ListRow, Skeleton, Tag } from '../ui'

/** How far ahead the panel looks for leaves, counted from today. */
const DAYS_AHEAD = 30
/** The leaves with nothing to hand over listed before "show all". */
const VISIBLE_LEAVES = 5

type Leave = CalendarData['leaves'][number]

/**
 * Leaves that run today come first, earliest end first, then the coming ones
 * by start; inside each group a leave with duties nobody took over leads.
 */
function inPanelOrder(leaves: Leave[], today: string): Leave[] {
  const order = (leave: Leave) => {
    const running = leave.starts_on <= today
    return `${running ? 0 : 1}|${leave.duties.length > 0 ? 0 : 1}|${running ? leave.ends_on : leave.starts_on}|${leave.display_name}`
  }
  return [...leaves].sort((a, b) => order(a).localeCompare(order(b)))
}

/** The leaves listed before "show all": every one with duties nobody took
 *  over, which the cut never hides, and the first few of the rest. */
function beforeShowAll(leaves: Leave[]): Leave[] {
  const cut = new Set(leaves.filter((leave) => leave.duties.length === 0).slice(VISIBLE_LEAVES))
  return leaves.filter((leave) => !cut.has(leave))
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
  const leaves = inPanelOrder(calendar.data?.leaves ?? [], today)
  const short = beforeShowAll(leaves)
  const onLeaveToday = leaves.filter((leave) => leave.starts_on <= today).map((leave) => {
    const roles = ALL_ROLES.filter((role) => leave.duties.some((duty) => duty.service_date === today && duty.role === role))
    return t.person(leave.display_name, formatDayShort(leave.ends_on), schedule.staffChange.roleList(roles.map((role) => roleLabels()[role])))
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
          {(showAll ? leaves : short).map((leave) => {
            const [first] = leave.duties
            return (
              <ListRow
                key={`${leave.member_id}|${leave.starts_on}`}
                aside={(leave.starts_on <= today || first) && (
                  <>
                    {leave.starts_on <= today && <Tag tone="sig">{mine.duties.ongoing}</Tag>}
                    {first && <Tag tone="bad">{t.uncovered(leave.duties.length)}</Tag>}
                    {first && (
                      <LinkButton size="sm" to={`/grafik?dzien=${first.service_date}`} aria-label={t.showCollisionOf(leave.display_name, formatDayShort(first.service_date))}>
                        {t.showCollision}
                      </LinkButton>
                    )}
                  </>
                )}
              >
                <b className="leaves-name"><AvailabilityMark kind="leave" /> {leave.display_name}</b>
                <small>{t.when(formatWeekdayRange(leave.starts_on, leave.ends_on), leave.working_days)}</small>
              </ListRow>
            )
          })}
          {short.length < leaves.length && (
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
