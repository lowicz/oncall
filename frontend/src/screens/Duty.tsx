import { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AssignmentRole, CurrentDuty, HandoverPair, ShareSession, UserRole, api } from '../api'
import { roleLabels } from '../lib/labels'
import { groupSwaps } from '../lib/swaps'
import { addDays, daysBetween, formatDateLong, formatDayShort, formatRange, formatShortDate, isIsoDate, relativeDay, warsawDate, weeksWord } from '../lib/dates'
import { useMessages } from '../i18n'
import { useNarrow } from '../hooks/useMediaQuery'
import { CalendarMatrix, CalendarRange, MatrixSummary, MatrixZoom } from '../components/CalendarMatrix'
import { MatrixControls } from '../components/MatrixControls'
import { LeavePanel } from '../components/LeavePanel'
import { ONLY_ON_DUTY, VIEW_KEY, VIEW_SLUGS, WEEKS, isZoom, viewOf } from '../lib/matrixView'
import { useUrlParams } from '../hooks/useUrlParams'
import { HandoverActions, HandoverViewer, NumberPill } from '../components/NumberHandover'
import { heldNumber, useForwardingNow } from '../hooks/useForwardingNow'
import { AnchorButton, Box, LinkButton, PageHeader, RoleLabel, SectionHeading, StatusBadge, Tag, cx } from '../ui'

const ROLE_ORDER: AssignmentRole[] = ['primary', 'secondary', 'late_shift']

/**
 * One role's duty right now, as a card for a phone: who, until when, a
 * "call" button, who is next. The 11–19 shift does not exist on days off
 * (PLAN.md §3), so an empty card there says "not applicable", not "somebody
 * forgot to staff it". The card of the reader's own role in the day's pair
 * (the PRIMARY's for anyone else) says where the on-call number rings. A
 * card showing the reader's own duty has no contact buttons: there is nobody
 * to reach.
 */
export function DutyCard({ duty, role, viewerName, todayDayOff, holidayName, numberRow }: {
  duty?: CurrentDuty
  role: AssignmentRole
  /** The reader's name in the rotation; absent for someone outside it. */
  viewerName?: string
  todayDayOff?: boolean
  holidayName?: string | null
  numberRow?: ReactNode
}) {
  const { card: t, nowStrip } = useMessages().duty
  const notApplicable = !duty && role === 'late_shift' && Boolean(todayDayOff)
  // The number as printed and, without its spaces, as dialled.
  const contactPhone = duty?.contact_phone ?? null
  const phone = contactPhone?.replace(/\s+/g, '')
  const roleLabel = roleLabels()[role]
  return (
    <article className={cx('dcard', !duty && 'dcard-none')} aria-label={roleLabel}>
      <div className="row row-between">
        <span className="dcard-role"><RoleLabel role={role} />{role === 'primary' && duty && t.now}</span>
        {duty?.is_override && <Tag tone="sig">{t.override}</Tag>}
        {duty?.is_day_off && <Tag>{t.dayOffRate}</Tag>}
      </div>
      <div className="dcard-name">
        {notApplicable
          ? t.notApplicable(holidayName ? t.holiday(holidayName) : t.dayOff)
          : duty?.assignee_name ?? t.unassigned}
      </div>
      {duty?.on_leave && (
        <div className="now-leave row-gap-6">
          <Tag>{nowStrip.onLeave}</Tag>
          <Tag tone="bad">{nowStrip.uncovered}</Tag>
        </div>
      )}
      {duty && !notApplicable ? (
        <>
          <div className="dcard-win">
            {duty.is_day_off ? t.allDay : `${duty.coverage_starts_at} → ${duty.coverage_ends_at}`}
            {' · '}{formatDayShort(duty.service_date)}
          </div>
          {(phone || duty.contact_email) && duty.assignee_name !== viewerName && (
            <div className="dcard-acts">
              {contactPhone && phone && (
                <AnchorButton href={`tel:${phone}`} size="sm" icon="phone" variant={role === 'primary' ? 'primary' : undefined}>
                  {t.call(contactPhone)}
                </AnchorButton>
              )}
              {phone && <AnchorButton href={`sms:${phone}`} size="sm" icon="sms">{t.sms}</AnchorButton>}
              {duty.contact_email && (
                <AnchorButton href={`mailto:${duty.contact_email}`} size="sm" icon="mail">{t.email}</AnchorButton>
              )}
            </div>
          )}
          {numberRow && <div className="dcard-num">{numberRow}</div>}
          {duty.next_assignee_name && duty.next_service_date && (
            <div className="dcard-next">
              {t.next(roleLabel)} <b>{duty.next_assignee_name}</b>, {relativeDay(duty.next_service_date)}
            </div>
          )}
        </>
      ) : (
        <div className="dcard-win">{notApplicable ? '' : t.nobody}</div>
      )}
    </article>
  )
}

/** Which side of the duty day's pair the reader is; a pair told to neither side is a coordinator's. */
function handoverViewer(pair: HandoverPair | null): HandoverViewer {
  if (!pair) return null
  if (pair.primary.is_you) return 'primary'
  return pair.secondary.is_you ? 'secondary' : 'coordinator'
}

/**
 * The days the matrix shows. A share link reads only its own range: a link
 * that fits the widest zoom is shown whole with nothing to move, a longer one
 * keeps the zoom and the arrows but its window never leaves the link.
 */
function matrixWindow(today: string, offset: number, zoom: MatrixZoom, share: ShareSession | null): {
  range: CalendarRange
  wholeLink: boolean
  canShiftBack: boolean
  canShiftForward: boolean
} {
  const length = WEEKS[zoom] * 7
  if (share && daysBetween(share.starts_on, share.ends_on) < WEEKS['8'] * 7) {
    return {
      range: { starts_on: share.starts_on, ends_on: share.ends_on },
      wholeLink: true,
      canShiftBack: false,
      canShiftForward: false,
    }
  }
  const wanted = addDays(today, offset)
  if (!share) {
    return { range: { starts_on: wanted, ends_on: addDays(wanted, length - 1) }, wholeLink: false, canShiftBack: true, canShiftForward: true }
  }
  const latest = addDays(share.ends_on, 1 - length)
  const start = wanted < share.starts_on ? share.starts_on : wanted > latest ? latest : wanted
  return {
    range: { starts_on: start, ends_on: addDays(start, length - 1) },
    wholeLink: false,
    canShiftBack: start > share.starts_on,
    canShiftForward: start < latest,
  }
}

/**
 * The landing screen. The title is today's date and the subtitle the state
 * of the published schedule; the strip above the page already says who is
 * on duty, so on a desktop the page goes straight to the risks and the
 * next weeks of the schedule. A phone has no strip and gets the duties as
 * cards with a call button instead. The window's start, its zoom and the
 * "only on duty" filter live in the URL (`?od=2026-09-14&zoom=8`), with the
 * matrix or list view, so a refresh keeps the view.
 */
export function DutyScreen({ role, displayName, hasTeamMember, share = null }: {
  role: UserRole
  displayName: string
  hasTeamMember: boolean
  /** A share-link session, which can read only the link's range. */
  share?: ShareSession | null
}) {
  const narrow = useNarrow()
  const t = useMessages()
  const today = warsawDate()
  const canCoordinate = role === 'coordinator' || role === 'admin'
  const inRotation = hasTeamMember || canCoordinate
  const schedule = useQuery({ queryKey: ['published-schedule'], queryFn: api.publishedSchedule })
  const swaps = useQuery({ queryKey: ['swaps'], queryFn: () => api.swaps(), enabled: inRotation })
  const fairness = useQuery({ queryKey: ['fairness', undefined], queryFn: () => api.fairness(), enabled: canCoordinate })
  const [params, setParams] = useUrlParams()
  const windowOf = (query: URLSearchParams) => {
    const zoomParam = query.get('zoom')
    const zoom: MatrixZoom = isZoom(zoomParam) ? zoomParam : '4'
    const start = query.get('od')
    const offset = isIsoDate(start) ? daysBetween(today, start) : 0
    return { zoom, offset, ...matrixWindow(today, offset, zoom, share) }
  }
  const { zoom, offset, range, wholeLink, canShiftBack, canShiftForward } = windowOf(params)
  const hideIdle = params.get(ONLY_ON_DUTY.key) === ONLY_ON_DUTY.value
  const view = viewOf(params.get(VIEW_KEY), narrow)
  // From the window the latest query shows: a share link may have clamped it
  // away from where the offset alone would put it.
  const shift = (days: number) => setParams((latest) => ({ od: addDays(windowOf(latest).range.starts_on, days) }))
  // The team holds nobody at all: no range has a row to zoom, filter or list,
  // so the empty state stands alone. A team that simply has no member active in
  // this window keeps its controls, so the view can move to where duties are.
  const nobodyNow = (summary: MatrixSummary) => summary.loaded && summary.people === 0 && !summary.teamHasMembers
  // "The next four weeks" only while the window starts today and is not a link's.
  const upcoming = offset === 0 && !share
  const current = schedule.data?.current ?? []
  const byRole = (value: AssignmentRole) => current.find((item) => item.role === value)
  const primary = byRole('primary')
  const secondary = byRole('secondary')
  const viewerName = hasTeamMember ? displayName : undefined
  const held = heldNumber(useForwardingNow().data)
  // The pair of the duty day the number belongs to, which before the
  // reminder hour is yesterday's, not the calendar day's `current`.
  const pair = held?.pair ?? null
  const viewer = handoverViewer(pair)
  // Where the number rings and what the pair may do about it: in the header
  // on a desktop, on the reader's card in the pair on a phone.
  const numberPill = held && (
    <NumberPill now={held} where={hasTeamMember && held.holder_name === displayName ? t.duty.handover.atYou : t.duty.handover.at(held.holder_name)} />
  )
  const receiverPhone = pair && current.find((duty) => duty.member_id === pair.secondary.member_id && duty.contact_phone)?.contact_phone
  const handoverActions = held && pair && viewer && (
    <HandoverActions now={held} pair={pair} receiverPhone={receiverPhone ?? null} viewer={viewer} />
  )
  const numberRow = numberPill && <>{numberPill}{handoverActions}</>
  // On a phone the row goes on the card of the reader's side of the pair (the
  // PRIMARY's for anyone else) while that card shows that person; before the
  // reminder hour it may show the next pair, or nobody, so the row stands
  // above the cards instead.
  const rowRole: AssignmentRole = viewer === 'secondary' ? 'secondary' : 'primary'
  const rowPerson = viewer === 'secondary' ? pair?.secondary.name : held?.handover?.from_name ?? held?.holder_name
  const rowOnCard = byRole(rowRole)?.assignee_name === rowPerson
  // Not `Boolean(schedule.data?.id)`: imported history is stored as a
  // superseded schedule and fills `id` too (MED5-01).
  const published = schedule.data?.is_published ? schedule.data : null
  const actionable = groupSwaps(swaps.data ?? [], { displayName, role }).actionable.length
  const ownAhead = hasTeamMember
    ? (schedule.data?.assignments ?? []).filter((item) => item.assignee_name === displayName && item.service_date >= today)
    : []
  const nextOwnDate = ownAhead.map((item) => item.service_date).sort()[0]
  // Every role of that day, the way Moje names it ("SECONDARY + 11–19").
  const nextOwnRoles = ROLE_ORDER.filter((value) => ownAhead.some((item) => item.service_date === nextOwnDate && item.role === value))
  const generatorHref = published?.ends_on
    ? `/generator?od=${addDays(published.ends_on, 1)}&do=${addDays(published.ends_on, 28)}`
    : '/generator'

  const subtitle = schedule.data && (
    <>
      <span>
        {published
          ? t.duty.published(formatShortDate(published.ends_on ?? today), published.published_at ? formatShortDate(warsawDate(published.published_at)) : null)
          : t.duty.notPublished}
        {schedule.data.today_is_day_off && ` · ${t.duty.todayIs(schedule.data.today_holiday_name ? t.duty.todayHoliday(schedule.data.today_holiday_name) : t.duty.todayDayOff)}`}
        {actionable > 0 && <> · <Link to="/zamiany">{t.duty.swapsWaiting(actionable)}</Link></>}
        {/* An empty team meets any criterion; saying so would mislead. */}
        {fairness.data && fairness.data.members.length > 0 && ` · ${fairness.data.criterion_met ? t.duty.fairnessMet : t.duty.fairnessNotMet}`}
      </span>
      {role === 'viewer' && <StatusBadge>{t.duty.readOnly}</StatusBadge>}
      {!narrow && numberPill}
    </>
  )

  return (
    <div className="page">
      <PageHeader
        title={formatDateLong(today)}
        sub={subtitle}
        actions={(inRotation || canCoordinate) && (
          <>
            {hasTeamMember && <LinkButton to="/moje#dostepnosc" icon="calendar">{t.duty.reportAvailability}</LinkButton>}
            {!narrow && handoverActions}
            {canCoordinate && <LinkButton to={generatorHref} variant="primary" icon="wand">{t.schedule.actions.generateNext}</LinkButton>}
          </>
        )}
      />
      {schedule.data && !published && (
        <Box tone="warn" role="status" title={t.duty.notPublishedYet}>
          {canCoordinate ? t.duty.notPublishedCoordinator : t.duty.notPublishedMember}
        </Box>
      )}
      {narrow && schedule.data && numberRow && !rowOnCard && <div className="row">{numberRow}</div>}
      {narrow && schedule.data && (
        <div className="dcards">
          <DutyCard role="primary" duty={primary} viewerName={viewerName} numberRow={rowOnCard && rowRole === 'primary' && numberRow} />
          <DutyCard role="secondary" duty={secondary} viewerName={viewerName} numberRow={rowOnCard && rowRole === 'secondary' && numberRow} />
          <DutyCard
            role="late_shift"
            duty={byRole('late_shift')}
            viewerName={viewerName}
            todayDayOff={schedule.data.today_is_day_off}
            holidayName={schedule.data.today_holiday_name}
          />
        </div>
      )}
      {narrow && nextOwnDate && (
        <p className="muted small">
          {t.duty.nextOwnDuty} <b>{formatDayShort(nextOwnDate)} · {nextOwnRoles.map((value) => roleLabels()[value]).join(' + ')}</b>
        </p>
      )}
      <CalendarMatrix
        role={role}
        displayName={displayName}
        range={range}
        zoom={zoom}
        view={view}
        hideIdle={hideIdle}
        heading={(summary) => (
          <SectionHeading
            title={upcoming ? t.duty.upcoming(weeksWord(WEEKS[zoom])) : formatRange(range.starts_on, range.ends_on)}
            meta={wholeLink ? t.duty.linkRange : upcoming ? formatRange(range.starts_on, range.ends_on) : weeksWord(WEEKS[zoom])}
            controls={!nobodyNow(summary) && (
              <MatrixControls
                zoom={zoom}
                onZoom={(value) => setParams({ zoom: value })}
                onShift={shift}
                onToday={() => setParams({ od: null })}
                hideIdle={hideIdle}
                onHideIdle={(value) => setParams({ [ONLY_ON_DUTY.key]: value ? ONLY_ON_DUTY.value : null })}
                view={view}
                onView={(value) => setParams({ [VIEW_KEY]: VIEW_SLUGS[value] })}
                showAvailability={role !== 'viewer'}
                showRange={!wholeLink}
                canShiftBack={canShiftBack}
                canShiftForward={canShiftForward}
                icsExport={hasTeamMember}
              />
            )}
          />
        )}
      />
      {/* Availability stays inside the team: a viewer account or a share link gets none to list. */}
      {role !== 'viewer' && <LeavePanel />}
    </div>
  )
}
