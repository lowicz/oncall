import { Fragment, ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AssignmentRole, CalendarData, CalendarEventRef, UserRole, api } from '../api'
import { availabilityLabels, cellLabel, roleLabels } from '../lib/labels'
import { coverageWindowText } from '../lib/coverage'
import { eventDates, formatDate, formatDay, formatDayShort, formatRange, formatShortDate, formatWeekday, fourWeekRangeEnd, warsawDate } from '../lib/dates'
import {
  LateShiftLink,
  availabilityByDay,
  availabilityDutyConflicts,
  blocksDuty,
  correctionRoles,
  coverageGaps,
  assignmentsByCell,
  groupByKey,
  hasDutyInRange,
  isWhole,
  memberGroup,
  memberGroupLabels,
  monthGroups,
  orderMembers,
  slotOf,
  staffingRuns,
  startsWeek,
} from '../lib/calendar'
import { locale, messages, useMessages } from '../i18n'
import { useGridNavigation } from '../hooks/useGridNavigation'
import { useUndoable } from '../hooks/useUndoable'
import { useRoleSwap } from '../hooks/useRoleSwap'
import { useStaffChange } from '../hooks/useStaffChange'
import { CalendarDayList } from './CalendarDayList'
import { DayEventDialog } from './DayEventDialog'
import {
  AvailabilityMark,
  Box,
  Button,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  LinkButton,
  Panel,
  RoleMark,
  Skeleton,
  Tag,
  cx,
  useToast,
} from '../ui'

export type MatrixZoom = '2' | '4' | '8'
export interface CalendarRange { starts_on: string; ends_on: string }
export interface MatrixSummary {
  loaded: boolean
  people: number
  onDuty: number
  teamHasMembers: boolean
  /** The staffable days without full coverage and the way to the first of them. */
  firstGap?: { count: number; date: string; show: () => void }
}
type Day = CalendarData['days'][number]
type Member = CalendarData['members'][number]

const ROLES: AssignmentRole[] = ['primary', 'secondary', 'late_shift']

/** How the 11–19 row stands to the policy's coupling (NP-07). */
function lateTag(link: LateShiftLink) {
  const t = messages().schedule.staffChange.tag
  const anchor = roleLabels()[link.anchor]
  return link.coupled ? t.coupled(anchor) : t.apart(anchor)
}

/** What a day is worth and why, as the inspector's title tag. */
function dayTag(day: Day) {
  const t = messages().schedule.dayTag
  if (day.holiday_name) return t.holiday(day.holiday_name)
  if (day.is_day_off) return t.dayOff
  return t.workday
}

/**
 * The people-by-days matrix with its day inspector.
 *
 * The screen around it decides the range, the zoom and the view; this
 * component fetches the calendar for that range, paints it, and owns the
 * inspector panel: reading a day, changing its staffing (coordinator), adding
 * an event, asking for a swap (member). `focusDay` and `focusPerson` come
 * from the command palette through the URL: the first opens the inspector on
 * that day, the second lights that person's row.
 */
export function CalendarMatrix({
  role,
  displayName,
  range,
  view = 'matrix',
  hideIdle = false,
  zoom = '4',
  focusDay,
  focusPerson,
  enabled = true,
  heading,
  showRisks = true,
}: {
  role: UserRole
  displayName: string
  range: CalendarRange
  view?: 'matrix' | 'list'
  hideIdle?: boolean
  zoom?: MatrixZoom
  focusDay?: string | null
  focusPerson?: string | null
  /** False while the screen is still working out the default range. */
  enabled?: boolean
  /** The ruled section heading drawn between the risk chips and the grid; a
   *  function receives whether the range has loaded, how many people it holds,
   *  how many of them have a duty in it and the first day without full coverage. */
  heading?: ReactNode | ((summary: MatrixSummary) => ReactNode)
  /** The "Teraz" screen carries the risk chips; the full schedule only those
   *  that say which roles are left with no reserve. */
  showRisks?: boolean
}) {
  const queryClient = useQueryClient()
  const today = warsawDate()
  const { schedule: t, calendarEvents } = useMessages()
  const calendar = useQuery({
    queryKey: ['calendar', range.starts_on, range.ends_on],
    queryFn: () => api.calendar(range.starts_on, range.ends_on),
    enabled,
    // Moving the window keeps the last range on screen until the next one
    // arrives, instead of collapsing the matrix to its skeleton.
    placeholderData: keepPreviousData,
  })
  // The inspector is day-scoped. `member` is the row that was clicked - context
  // for reading the day, never the target of a staffing change (MED6-03). The
  // change form names its person explicitly through `staffMemberId`.
  const [selected, setSelected] = useState<{ member?: Member; day: Day } | null>(null)
  const [selectedRole, setSelectedRole] = useState<AssignmentRole>('primary')
  const [eventDialogOpen, setEventDialogOpen] = useState(false)
  const undoable = useUndoable()
  const toast = useToast()

  const roleSwap = useRoleSwap({
    data: calendar.data,
    serviceDate: selected?.day.service_date,
    coordinates: role === 'coordinator' || role === 'admin',
  })

  const staffChange = useStaffChange({
    data: calendar.data,
    serviceDate: selected?.day.service_date,
    coordinates: role === 'coordinator' || role === 'admin',
    onSaved: () => closeInspector(),
    onOpenDay: (nextRole) => selected && openDay(selected.day, selected.member, nextRole),
  })

  const closeInspector = () => {
    roleSwap.close()
    staffChange.close()
    setSelected(null)
    setEventDialogOpen(false)
  }
  const openDay = (day: Day, member: Member | undefined, nextRole: AssignmentRole) => {
    if (staffChange.pending || calendar.isPlaceholderData) return
    roleSwap.close()
    staffChange.close()
    setSelected({ member, day })
    setSelectedRole(nextRole)
    setEventDialogOpen(false)
  }
  const refreshCalendar = () => queryClient.invalidateQueries({ queryKey: ['calendar'] })
  const eventCreated = (event: CalendarEventRef) => {
    setEventDialogOpen(false)
    // The window is modal over the open day, so that day is still open.
    setSelected((current) => current && {
      ...current,
      day: { ...current.day, events: [...current.day.events, event] },
    })
    refreshCalendar()
  }
  // An event is deleted at once and offered back in the toast: Undo creates
  // it again over the whole range it had, read before the delete because the
  // day only carries its title and colour.
  const deleteEvent = useMutation({
    mutationFn: ({ event, day }: { event: CalendarEventRef; day: string }) => undoable({
      execute: async () => {
        const stored = (await api.calendarEvents(day, day)).find((item) => item.id === event.id)!
        await api.deleteCalendarEvent(event.id)
        return stored
      },
      undo: async ({ starts_on, ends_on, title, color }) => {
        const restored = await api.createCalendarEvent({ starts_on, ends_on, title, color })
        setSelected((current) => current && current.day.service_date >= starts_on && current.day.service_date <= ends_on ? {
          ...current,
          day: { ...current.day, events: [...current.day.events, restored] },
        } : current)
        refreshCalendar()
      },
      message: (stored) => ({ title: calendarEvents.toast.deleted(event.title), description: eventDates(stored) }),
    }),
    onSuccess: (_result, { event: { id } }) => {
      setSelected((current) => current ? {
        ...current,
        day: { ...current.day, events: current.day.events.filter((event) => event.id !== id) },
      } : null)
      refreshCalendar()
    },
  })
  const canCoordinate = role === 'coordinator' || role === 'admin'
  const data = calendar.data

  const gaps = useMemo(() => (data ? coverageGaps(data) : []), [data])
  const dutyConflicts = useMemo(() => (data ? availabilityDutyConflicts(data) : []), [data])
  // An entry whose last colliding duty has just found another holder is said
  // once, so the coordinator knows that leave is done with. Silent when the
  // entry no longer covers those days, a duty is left unstaffed, or the range
  // does not hold the whole entry and so cannot know its other duties.
  const seenConflicts = useRef(dutyConflicts)
  useEffect(() => {
    const before = seenConflicts.current
    seenConflicts.current = dutyConflicts
    if (!data || !canCoordinate) return
    for (const items of groupByKey(before, (item) => `${item.member_id}|${item.entry_starts_on}`).values()) {
      const [{ member_id, kind }] = items
      const covers = (entry: CalendarData['availability'][number], date: string) => entry.starts_on <= date && date <= entry.ends_on
      const kept = data.availability.find((entry) => entry.member_id === member_id && entry.kind === kind && isWhole(entry)
        && items.every((item) => covers(entry, item.service_date)))
      const handedOver = kept
        && items.every((item) => slotOf(data, item.service_date, item.role))
        && !dutyConflicts.some((item) => item.member_id === member_id && covers(kept, item.service_date))
      if (handedOver) toast.success(t.inspector.allCovered(kind === 'leave', formatRange(kept.entry_starts_on, kept.entry_ends_on)))
    }
    // Runs when the conflicts change; the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dutyConflicts])
  // The roles that entries leave with no reserve or short of people: the
  // server counts them for coordinators only, and from today on.
  const staffing = useMemo(() => staffingRuns(data?.staffing ?? []), [data])
  const gapDates = useMemo(() => new Set(gaps.map((gap) => gap.service_date)), [gaps])
  const dayByDate = useMemo(() => new Map((data?.days ?? []).map((day) => [day.service_date, day])), [data])
  // What the cells and the inspector read, looked up instead of searched for
  // in every cell of every render.
  const cellAssignments = useMemo(
    () => assignmentsByCell(data?.assignments ?? []),
    [data],
  )
  const slots = useMemo(() => new Map((data?.assignments ?? []).map((item) => [`${item.service_date}|${item.role}`, item])), [data])
  const cellAvailability = useMemo(() => availabilityByDay(data?.availability ?? [], data?.days ?? []), [data])
  // A gap inside a published schedule is staffable by an override; a gap beyond
  // every published range needs a new publication, so the two must not be
  // announced with the same words (HGH-02).
  const publishedGaps = useMemo(() => gaps.filter((gap) => dayByDate.get(gap.service_date)?.published), [gaps, dayByDate])
  const outsideGaps = useMemo(() => gaps.filter((gap) => !dayByDate.get(gap.service_date)?.published), [gaps, dayByDate])
  const months = useMemo(() => (data ? monthGroups(data.days) : []), [data])
  const members = useMemo(() => {
    if (!data) return []
    const ordered = orderMembers(data.members, data.assignments, displayName)
    return hideIdle ? ordered.filter((member) => hasDutyInRange(member, data.assignments)) : ordered
  }, [data, displayName, hideIdle])
  const summary = useMemo<MatrixSummary>(() => ({
    loaded: Boolean(data),
    people: data?.members.length ?? 0,
    onDuty: data ? data.members.filter((member) => hasDutyInRange(member, data.assignments)).length : 0,
    teamHasMembers: data?.team_has_members ?? false,
  }), [data])
  // Nobody belongs to the rotation in this range: there is no row to draw, so
  // the matrix, the day list and "only on duty" have nothing to say. A team
  // with nobody in it at all reads apart from a range that simply holds none of
  // its members - the first tells an admin to add people, the second does not.
  const noPeople = summary.loaded && summary.people === 0
  const emptyTeam = noPeople && !summary.teamHasMembers
  const noneInRange = noPeople && summary.teamHasMembers
  // Duties per person in the range, drawn as a load bar under the name so the
  // eye can compare rows without counting marks.
  const load = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of data?.assignments ?? []) {
      counts.set(item.assignee_name, (counts.get(item.assignee_name) ?? 0) + 1)
    }
    const max = Math.max(1, ...counts.values())
    return { counts, max }
  }, [data])

  const grid = useGridNavigation(members.length, data?.days.length ?? 0)

  // A day named in the URL (from the palette or a link) opens the inspector
  // once per value; a person named there lights the row and scrolls to it.
  const consumedDay = useRef<string | null>(null)
  useEffect(() => {
    if (!data || calendar.isPlaceholderData || !focusDay || consumedDay.current === focusDay) return
    const day = dayByDate.get(focusDay)
    if (!day) return
    consumedDay.current = focusDay
    openDay(day, undefined, 'primary')
    const col = data.days.findIndex((item) => item.service_date === focusDay)
    if (col >= 0 && view === 'matrix') grid.focusCell(0, col)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, calendar.isPlaceholderData, focusDay, dayByDate])
  const rowRefs = useRef(new Map<string, HTMLTableRowElement | null>())
  const consumedPerson = useRef<string | null>(null)
  useEffect(() => {
    if (!data || !focusPerson || consumedPerson.current === focusPerson) return
    const row = rowRefs.current.get(focusPerson)
    if (!row) return
    consumedPerson.current = focusPerson
    row.scrollIntoView({ block: 'center' })
  }, [data, focusPerson, members])

  const selectedDayPublished = selected ? (dayByDate.get(selected.day.service_date)?.published ?? true) : true
  // Every availability entry that covers the open day, named - the inspector is
  // about the whole day, not the one row that was clicked (MED6-03).
  const dayAvailability = useMemo(() => {
    if (!data || !selected) return []
    return data.availability
      .filter((item) => item.starts_on <= selected.day.service_date && item.ends_on >= selected.day.service_date)
      .map((item) => ({
        ...item,
        display_name: data.members.find((member) => member.id === item.member_id)?.display_name ?? t.unknownPerson,
      }))
      .sort((a, b) => a.display_name.localeCompare(b.display_name, locale()))
  }, [data, selected, t])
  // The people on duty that day despite an entry that blocks it, as one frame
  // per person above the role rows: the roles they hold, where the day stands
  // among the colliding days of the same entry, and the next of those days.
  const dayConflicts = selected && canCoordinate
    ? dutyConflicts.filter((item) => item.service_date === selected.day.service_date)
    : []
  const roleList = (roles: AssignmentRole[]) => t.staffChange.roleList(roles.map((item) => roleLabels()[item]))
  const dayFrames = [...groupByKey(dayConflicts, (item) => item.member_id).values()].map((items) => {
    const [first] = items
    const days = [...new Set(dutyConflicts
      .filter((item) => item.member_id === first.member_id && item.entry_starts_on === first.entry_starts_on)
      .map((item) => item.service_date))].sort((a, b) => a.localeCompare(b))
    const index = days.indexOf(first.service_date)
    const roles = ROLES.filter((item) => items.some((conflict) => conflict.role === item))
    return {
      ...first,
      roles,
      position: index + 1,
      total: days.length,
      next: dayByDate.get(days[index + 1]),
      title: first.kind === 'leave'
        ? t.inspector.collisionLeave(first.display_name, roleList(roles), formatRange(first.entry_starts_on, first.entry_ends_on))
        : t.inspector.collision(first.display_name, roleList(roles), formatShortDate(first.service_date), availabilityLabels().unavailable),
    }
  })
  /** The roles the change form opens on from a frame: 11–19 goes along where the policy carries it. */
  const movedFrom = ([first]: AssignmentRole[]) => (first === 'late_shift' ? [first] : correctionRoles(first, null, staffChange.link).roles)
  const openStaffChange = (nextRole: AssignmentRole) => {
    roleSwap.close()
    setSelectedRole(nextRole)
    staffChange.openFor(nextRole)
  }
  // The risk chips jump to a day the calendar itself reported (a gap, a
  // conflict), so the day is always among the loaded ones.
  const jumpToDate = (days: CalendarData['days'], date: string) => {
    const index = days.findIndex((item) => item.service_date === date)
    if (view === 'matrix') grid.focusCell(0, index)
    openDay(days[index], undefined, 'primary')
  }
  const selectedGap = selected ? gaps.find((gap) => gap.service_date === selected.day.service_date) : undefined
  const ownRole = selected
    ? data?.assignments.find((item) => item.service_date === selected.day.service_date && item.assignee_name === displayName)?.role
    : undefined

  const riskChips = data && (staffing.length > 0 || showRisks)

  return (
    <>
      {riskChips && (
        <ChipRow label={t.risks.label}>
          {/* Only the staffable kind is a jump target; jumping to a day nobody
              can fix was the trap behind HGH-02. */}
          {showRisks && publishedGaps.length > 0 && (
            <Chip tone="bad" onClick={() => jumpToDate(data.days, publishedGaps[0].service_date)} title={t.risks.showFirstGap}>
              {t.risks.gapDays(publishedGaps.length)}
              {' · '}
              {publishedGaps.slice(0, 3).map((gap) => formatDate(gap.service_date).slice(0, 5)).join(', ')}
              {publishedGaps.length > 3 ? '…' : ''}
            </Chip>
          )}
          {showRisks && outsideGaps.length > 0 && (
            <Chip tone="warn" title={canCoordinate ? t.risks.outsideNeedsPublishing : t.risks.outsideNotPublished}>
              {t.risks.outsideDays(outsideGaps.length)}
            </Chip>
          )}
          {showRisks && canCoordinate && dutyConflicts.length > 0 && (
            <Chip tone="bad" onClick={() => jumpToDate(data.days, dutyConflicts[0].service_date)} title={t.risks.showFirstConflict}>
              {t.risks.conflictDuties(dutyConflicts.every((item) => item.kind === dutyConflicts[0].kind) ? dutyConflicts[0].kind : 'both', dutyConflicts.length)}
            </Chip>
          )}
          {staffing.map((run) => {
            const range = formatRange(run.service_date, run.ends_on)
            const roles = roleList(run.roles)
            return (
              <Chip key={`${run.service_date}|${run.roles}`} tone={run.available < run.needed ? 'bad' : 'warn'} onClick={() => jumpToDate(data.days, run.service_date)} title={t.risks.showStaffingDay}>
                {run.available < run.needed ? t.risks.shortOfPeople(range, roles, run.needed - run.available) : t.risks.noReserve(range, roles, run.available)}
              </Chip>
            )
          })}
          {showRisks && gaps.length === 0 && (!canCoordinate || dutyConflicts.length === 0) && (
            <Chip tone="ok">{t.risks.fullCoverage}</Chip>
          )}
        </ChipRow>
      )}
      {typeof heading === 'function'
        ? heading(data && publishedGaps.length > 0
          ? { ...summary, firstGap: { count: publishedGaps.length, date: publishedGaps[0].service_date, show: () => jumpToDate(data.days, publishedGaps[0].service_date) } }
          : summary)
        : heading}
      {calendar.error && <ErrorState error={calendar.error} onRetry={() => calendar.refetch()} />}
      {(calendar.isLoading || !enabled) && (
        <div className="panel sk-block" role="status" aria-busy="true" aria-label={t.loading}>
          <Skeleton height={22} width="min(340px, 100%)" />
          <Skeleton height={34 * 5} />
        </div>
      )}
      {emptyTeam && (
        role === 'admin' ? (
          <EmptyState
            icon="people"
            title={t.empty.nobodyYet}
            description={t.empty.addPeople}
            action={<LinkButton to="/osoby" icon="people">{t.empty.openPeople}</LinkButton>}
          />
        ) : (
          <EmptyState icon="people" title={t.empty.noPeople} />
        )
      )}
      {noneInRange && (
        <EmptyState icon="people" title={t.empty.nobodyInRange} />
      )}
      {data && !noPeople && hideIdle && members.length === 0 && (
        <EmptyState compact icon="calendar" title={t.empty.nobodyOnDuty} />
      )}
      {data && !noPeople && view === 'list' && (
        <CalendarDayList
          data={data}
          displayName={displayName}
          gaps={gaps}
          selectedDate={selected?.day.service_date}
          onSelectDay={(day, nextRole) => {
            const member = members.find((item) => item.display_name === displayName)
            openDay(day, member, nextRole)
          }}
        />
      )}
      {data && view === 'matrix' && members.length > 0 && (
        <div className="mx panel" role="region" aria-label={t.grid.region} aria-busy={calendar.isPlaceholderData || undefined} tabIndex={-1}>
          <table className="m" data-zoom={zoom}>
            <caption className="sr-only">{t.grid.caption(formatDate(range.starts_on), formatDate(range.ends_on))}</caption>
            <thead>
              <tr className="mrow">
                <th scope="row" className="who"><span className="sr-only">{t.grid.month}</span></th>
                {months.map((month) => (
                  <th key={month.key} scope="col" colSpan={month.span} className="mo">
                    {month.span >= 4 ? month.label : month.shortLabel}
                  </th>
                ))}
              </tr>
              <tr className="drow">
                <th scope="col" className="who">{t.grid.person}</th>
                {data.days.map((day) => {
                  const isToday = day.service_date === today
                  const gap = gapDates.has(day.service_date) && day.published
                  return (
                    <th
                      scope="col"
                      key={day.service_date}
                      className={cx(day.is_day_off && 'we', startsWeek(day) && 'wk', isToday && 'td', gap && 'gap')}
                      title={[day.holiday_name, ...day.events.map((event) => event.title), gap ? t.grid.noFullCoverage : null]
                        .filter(Boolean).join(' · ') || undefined}
                      aria-label={[formatWeekday(day.service_date), day.service_date.slice(8), day.holiday_name, ...day.events.map((event) => event.title), gap ? t.grid.noFullCoverage : null]
                        .filter(Boolean).join(' · ')}
                    >
                      <span>{formatWeekday(day.service_date)}</span>
                      <b>{day.service_date.slice(8)}</b>
                      {gap && <span className="sr-only">{t.grid.noFullCoverage}</span>}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {members.map((member, rowIndex) => {
                const group = memberGroup(member, data.assignments, displayName)
                const previousGroup = rowIndex > 0 ? memberGroup(members[rowIndex - 1], data.assignments, displayName) : null
                const showGroupCaption = group !== 'you' && group !== previousGroup
                const you = member.display_name === displayName
                const out = Boolean(member.active_until && member.active_until < range.starts_on)
                const highlighted = focusPerson === member.display_name
                const count = load.counts.get(member.display_name) ?? 0
                return (
                  <Fragment key={member.id}>
                    {showGroupCaption && (
                      <tr className="grp">
                        <td className="who" colSpan={data.days.length + 1}>{memberGroupLabels()[group]}</td>
                      </tr>
                    )}
                    <tr ref={(node) => { rowRefs.current.set(member.display_name, node) }} aria-current={highlighted || undefined}>
                      <th scope="row" className="who">
                        <span className={cx('who-name', you && 'who-you')} title={member.display_name}>{member.display_name}</span>
                        {you && <span className="who-tag who-you">{t.grid.you}</span>}
                        {out && <span className="who-tag who-out">{t.grid.outOfRotation}</span>}
                        {highlighted && <span className="who-tag who-hl">{t.grid.highlighted}</span>}
                        <span className="who-load" aria-hidden="true">
                          <i style={{ width: `${(count / load.max) * 100}%` }} />
                        </span>
                        <span className="sr-only">{t.grid.dutiesInRange(count)}</span>
                      </th>
                      {data.days.map((day, colIndex) => {
                        const assignments = cellAssignments.get(`${day.service_date}|${member.display_name}`) ?? []
                        const availability = cellAvailability.get(`${member.id}|${day.service_date}`)
                        const isSelected = selected?.day.service_date === day.service_date && selected.member?.id === member.id
                        // A duty on a day the person cannot take one is said, not only shown.
                        const collision = blocksDuty(availability?.kind) ? t.grid.collision : ''
                        return (
                          <td
                            key={day.service_date}
                            className={cx(day.is_day_off && 'we', startsWeek(day) && 'wk', day.service_date === today && 'td', availability?.kind === 'leave' && 'lv')}
                          >
                            <button
                              type="button"
                              className={cx('cell', isSelected && 'cell-sel', highlighted && 'cell-hl', day.events.length > 0 && 'cell-ev')}
                              aria-current={isSelected || undefined}
                              style={day.events[0] ? { ['--ev' as string]: `var(--ev-${day.events[0].color})` } : undefined}
                              {...grid.cellProps(rowIndex, colIndex)}
                              onClick={() => openDay(day, member, assignments[0]?.role ?? 'primary')}
                              aria-label={cellLabel(
                                member.display_name,
                                day,
                                assignments.map((assignment) => ({
                                  role: assignment.role,
                                  note: [assignment.change_kind ? t.changes[assignment.change_kind] : '', collision].filter(Boolean).join(' '),
                                })),
                                availability?.kind,
                              )}
                            >
                              {assignments.map((assignment) => (
                                // The space keeps two marks two words, as the cell's name reads them.
                                <Fragment key={assignment.role}><RoleMark role={assignment.role} change={assignment.change_kind} size={zoom === '8' ? 'sm' : undefined} />{' '}</Fragment>
                              ))}
                              {availability && <AvailabilityMark kind={availability.kind} />}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <Panel
        open={Boolean(selected)}
        onClose={() => { if (!staffChange.pending) closeInspector() }}
        title={selected ? formatDay(selected.day.service_date) : ''}
        meta={selected && (
          <>
            <Tag>{dayTag(selected.day)}</Tag>
            {!selectedDayPublished && <Tag>{t.inspector.outsidePublication}</Tag>}
            {selected.member && <Tag>{t.inspector.openedFromRow(selected.member.display_name)}</Tag>}
          </>
        )}
        footer={roleSwap.open ? roleSwap.footer : staffChange.open ? staffChange.footer : (
          <>
            {canCoordinate && selected && !selectedDayPublished && selected.day.service_date >= today && (
              <LinkButton
                to={`/generator?od=${selected.day.service_date}&do=${fourWeekRangeEnd(selected.day.service_date)}`}
                onClick={closeInspector}
                variant="primary"
              >
                {t.inspector.openGenerator}
              </LinkButton>
            )}
            {canCoordinate && selected && selectedDayPublished && (
              <>
                <Button onClick={() => setEventDialogOpen(true)}>{t.inspector.event}</Button>
                <span className="sp" />
                {/* A collision frame carries the day's one primary action. */}
                <Button variant={dayFrames.length > 0 ? 'default' : 'primary'} onClick={() => openStaffChange(selectedRole)}>{t.inspector.changeStaffing}</Button>
              </>
            )}
            {!canCoordinate && selected && ownRole && role !== 'viewer' && (
              <LinkButton
                to={`/zamiany?data=${selected.day.service_date}&rola=${ownRole}`}
                onClick={closeInspector}
                variant="primary"
                icon="swap"
              >
                {t.inspector.requestSwap}
              </LinkButton>
            )}
          </>
        )}
      >
        {selected && !selectedDayPublished && (
          <Box tone="muted">
            {selected.day.service_date < today
              // A past day is history: nothing to generate for it any more.
              ? (ROLES.some((item) => slots.has(`${selected.day.service_date}|${item}`)) ? t.inspector.pastImported : t.inspector.pastOutside)
              : `${t.inspector.outsideRange} ${canCoordinate ? t.inspector.outsideRangeCoordinator : t.inspector.outsideRangeMember}`}
          </Box>
        )}
        {selected && (
          <>
            {selectedGap && selectedDayPublished && !staffChange.open && (
              <Box tone="bad" title={t.inspector.noFullCoverage}>
                {t.inspector.unstaffedRoles(selectedGap.missing.map((item) => roleLabels()[item]).join(', '))}
              </Box>
            )}
            {!staffChange.open && dayFrames.map(({ next, ...frame }) => (
              <Box key={frame.member_id} tone="warn" role="status" title={frame.title}>
                {frame.note && `${t.inspector.collisionNote(frame.kind === 'leave', frame.note)} `}
                {frame.whole && frame.total > 1 && t.inspector.collisionPosition(frame.kind === 'leave', frame.position, frame.total)}
                {selectedDayPublished && (
                  <div className="box-next row">
                    <Button size="sm" variant="primary" onClick={() => openStaffChange(frame.roles[0])}>{t.inspector.changePersonFor(roleList(movedFrom(frame.roles)))}</Button>
                    {next && (
                      <button type="button" className="link-btn" onClick={() => openDay(next, undefined, 'primary')}>
                        {t.inspector.nextCollision(formatDayShort(next.service_date))}
                      </button>
                    )}
                  </div>
                )}
              </Box>
            ))}
            <div className="roles" role="group" aria-label={t.inspector.dayStaffing}>
              {ROLES.map((item) => {
                const slot = slots.get(`${selected.day.service_date}|${item}`)
                const conflict = dayFrames.find((frame) => frame.roles.includes(item))
                const notApplicable = item === 'late_shift' && selected.day.is_day_off
                const missing = !slot && !notApplicable && selectedGap?.missing.includes(item)
                const body = (
                  <>
                    <RoleMark role={item} change={slot?.change_kind} />
                    <span className="role-n">
                      {notApplicable
                        ? <span className="muted">{t.inspector.notApplicableDayOff}</span>
                        : (slot?.assignee_name ?? <span className={missing ? undefined : 'muted'}>{t.inspector.unstaffed}</span>)}
                      {item === 'late_shift' && staffChange.link && (
                        <Tag className="tag-late">{lateTag(staffChange.link)}</Tag>
                      )}
                      {!notApplicable && (
                        <small>{coverageWindowText(selected.day, item)}{slot?.change_kind && ` · ${t.changes[slot.change_kind]}`}</small>
                      )}
                    </span>
                    {conflict && <span className="sr-only">{conflict.title}</span>}
                  </>
                )
                let lit = selectedRole === item
                if (roleSwap.open) lit = roleSwap.covers(item)
                else if (staffChange.open) lit = staffChange.covers(item)
                const className = cx('role-row', lit && 'role-row-sel', missing && 'role-row-gap')
                return (
                  <Fragment key={item}>
                    {canCoordinate && selectedDayPublished && !notApplicable ? (
                      <button
                        type="button"
                        className={className}
                        onClick={() => openStaffChange(item)}
                        aria-expanded={staffChange.open ? lit : undefined}
                        aria-controls={staffChange.open ? staffChange.controls : undefined}
                        aria-label={[
                          slot ? t.inspector.changeRole(roleLabels()[item], slot.assignee_name) : t.inspector.staffRole(roleLabels()[item]),
                          item === 'late_shift' && staffChange.link && lateTag(staffChange.link),
                          conflict?.title,
                        ].filter(Boolean).join('. ')}
                      >
                        {body}
                        {/* The whole row is the button; this only shows that it is one. */}
                        <span className={cx('btn', 'btn-sm', slot && 'btn-ghost')} aria-hidden="true">{slot ? t.inspector.changeStaffing : t.inspector.staff}</span>
                      </button>
                    ) : (
                      <div className={className}>{body}</div>
                    )}
                    {item === 'primary' && !staffChange.open && roleSwap.trigger}
                  </Fragment>
                )
              })}
            </div>
            {staffChange.form}
            {roleSwap.frame}
            {!staffChange.open && selected.day.events.length > 0 && (
              <div className="stack-sm">
                <div className="impact-h">{t.inspector.events}</div>
                {selected.day.events.map((event) => (
                  <div key={event.id} className="row row-between">
                    <span><i className="event-swatch" style={{ background: `var(--ev-${event.color})` }} />{event.title}</span>
                    {canCoordinate && (
                      <Button size="sm" variant="ghost" icon="trash" disabled={deleteEvent.isPending} onClick={() => { deleteEvent.reset(); deleteEvent.mutate({ event, day: selected.day.service_date }) }}>{t.inspector.delete}</Button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!staffChange.open && dayAvailability.length > 0 && (
              <div className="avail">
                <div className="impact-h">{t.inspector.availabilityToday}</div>
                {dayAvailability.map((item) => (
                  <div key={`${item.member_id}-${item.starts_on}`} className="avail-row">
                    <AvailabilityMark kind={item.kind} />
                    {/* A leave is read with its whole range: the day alone does not say when the person is back. */}
                    <span>{item.display_name}: {availabilityLabels()[item.kind]}{item.kind === 'leave' ? ` (${formatRange(item.entry_starts_on, item.entry_ends_on)})` : ''}{item.note ? ` - ${item.note}` : ''}</span>
                    {/* A leave written after its first day says so, with who wrote it and when. */}
                    {item.backfilled_on && <Tag>{t.inspector.backfilled(item.backfilled_by, formatShortDate(item.backfilled_on))}</Tag>}
                  </div>
                ))}
              </div>
            )}
            {deleteEvent.error && <Box tone="bad" role="alert" title={deleteEvent.error.message} />}
          </>
        )}
      </Panel>

      <DayEventDialog
        serviceDate={eventDialogOpen && selected ? selected.day.service_date : null}
        onClose={() => setEventDialogOpen(false)}
        onCreated={eventCreated}
      />
    </>
  )
}
