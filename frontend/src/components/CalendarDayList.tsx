import { Fragment, useMemo } from 'react'
import { AssignmentRole, CalendarData } from '../api'
import { availabilityLabels, roleLabels } from '../lib/labels'
import { addDays, formatDay, formatRange, formatWeekday, isMonday, isoWeek, warsawDate, weekdayIndex } from '../lib/dates'
import { CoverageGap, availabilityByDay, groupByKey } from '../lib/calendar'
import { useMessages } from '../i18n'
import { AvailabilityMark, RoleMark, Tag, cx } from '../ui'

const ORDER: AssignmentRole[] = ['primary', 'secondary', 'late_shift']

/**
 * Day-by-day alternative to the people-by-days matrix.
 *
 * A 30-column grid can only be scrolled sideways on a phone; reading one day
 * at a time is how the schedule is actually consulted there.
 */
export function CalendarDayList({ data, displayName, gaps, onSelectDay, selectedDate }: {
  data: CalendarData
  displayName: string
  gaps: CoverageGap[]
  onSelectDay: (day: CalendarData['days'][number], role: AssignmentRole) => void
  selectedDate?: string | null
}) {
  const t = useMessages().schedule.dayList
  const today = warsawDate()
  const gapsByDate = new Map(gaps.map((gap) => [gap.service_date, gap.missing]))
  const me = data.members.find((member) => member.display_name === displayName)
  // Every day looks its duties and availability up instead of searching the payload.
  const dayAssignments = useMemo(() => groupByKey(data.assignments, (item) => `${item.service_date}|${item.role}`), [data.assignments])
  const dayAvailability = useMemo(() => availabilityByDay(data.availability, data.days), [data.availability, data.days])
  // A week heading before Monday (and before the first day, which may not be
  // one): the ISO week number and the Monday-Sunday span it covers.
  const weekHeading = (day: CalendarData['days'][number], index: number) => {
    if (index > 0 && !isMonday(day.service_date)) return null
    const monday = addDays(day.service_date, -weekdayIndex(day.service_date))
    return (
      <div className="week-h" role="presentation">
        {t.week(isoWeek(day.service_date), formatRange(monday, addDays(monday, 6)))}
      </div>
    )
  }

  return (
    <div className="panel" role="list" aria-label={t.label}>
      {data.days.map((day, index) => {
        const missing = gapsByDate.get(day.service_date) ?? []
        const mine = me && dayAvailability.get(`${me.id}|${day.service_date}`)
        // The band of the matrix, in words: the colleagues on leave that day
        // (the reader's own entry is the mark beside it).
        const onLeave = data.members.filter((member) => member.id !== me?.id && dayAvailability.get(`${member.id}|${day.service_date}`)?.kind === 'leave')
        return (
          <Fragment key={day.service_date}>
            {weekHeading(day, index)}
            <div
              role="listitem"
              className={cx(
                'dayrow',
                day.is_day_off && 'dayrow-we',
                day.service_date === today && 'dayrow-td',
                missing.length > 0 && day.published && 'dayrow-gap',
                selectedDate === day.service_date && 'dayrow-sel',
              )}
            >
              <div className="dayrow-dt">
                {formatWeekday(day.service_date)}
                <b>{day.service_date.slice(8)}</b>
                {day.service_date.slice(5, 7)}
              </div>
              <div className="dayrow-rs">
                {ORDER.map((role) => {
                  const assignment = dayAssignments.get(`${day.service_date}|${role}`)?.[0]
                  if (!assignment && role === 'late_shift' && day.is_day_off) return null
                  const you = assignment?.assignee_name === displayName
                  return (
                    <button
                      type="button"
                      key={role}
                      className="dayrow-role"
                      onClick={() => onSelectDay(day, role)}
                      aria-label={`${roleLabels()[role]}, ${formatDay(day.service_date)}, ${assignment?.assignee_name ?? t.unstaffed}`}
                    >
                      <RoleMark role={role} change={assignment?.change_kind} />
                      <span className={cx(you && 'dayrow-you', !assignment && 'muted')}>
                        {assignment?.assignee_name ?? t.unstaffed}
                      </span>
                    </button>
                  )
                })}
                {/* A span: a `div` here is the two-column role row. */}
                {onLeave.length > 0 && <span className="small muted">{t.onLeave(onLeave.map((member) => member.display_name).join(', '))}</span>}
                {(day.is_day_off || day.events.length > 0 || mine) && (
                  <div className="row row-gap-6 small">
                    {day.is_day_off && <Tag>{day.holiday_name ?? '2X'}</Tag>}
                    {day.events.map((event) => (
                      <Tag key={event.id}><i className="event-swatch" style={{ background: `var(--ev-${event.color})` }} />{event.title}</Tag>
                    ))}
                    {mine && <AvailabilityMark kind={mine.kind} withLabel />}
                  </div>
                )}
              </div>
              <div className="dayrow-aside">
                {missing.length > 0 && day.published && (
                  <Tag tone="bad">{t.missing(missing.map((role) => roleLabels()[role]).join(', '))}</Tag>
                )}
                {!day.published && <Tag>{t.outsidePublication}</Tag>}
                {mine && <span className="sr-only">{t.yourAvailability(availabilityLabels()[mine.kind])}</span>}
              </div>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}
