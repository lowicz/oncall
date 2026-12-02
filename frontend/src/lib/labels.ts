import { AssignmentRole, AvailabilityKind, CalendarEventColor, DraftSchedule, LateShiftAnchor, RotationMode, SwapStatus } from '../api'
import { messages } from '../i18n/messages'
import { formatDay } from './dates'

/**
 * Names of the domain's codes in the current language. Each helper reads the
 * catalog when called, so a screen that re-renders on a language change
 * gets the new words without holding on to a stale table.
 */
export const roleLabels = (): Record<AssignmentRole, string> => messages().labels.roles

/** Labels of the fairness lenses, including the two non-role ones. */
export const lensLabels = (): Record<string, string> => messages().labels.lenses

export const availabilityLabels = (): Record<AvailabilityKind, string> => messages().labels.availability

/** Each kind's colour class (`am-*`, `avail-day-*`, the brush), in the order the kinds are listed and painted. */
export const availabilityTone: Record<AvailabilityKind, 'na' | 'ur' | 'wn' | 'ch'> = { unavailable: 'na', leave: 'ur', prefer_not: 'wn', prefer: 'ch' }

/** The one letter each kind is marked with, in the matrix and in the member's calendar alike. */
export const availabilityCodes = (): Record<AvailabilityKind, string> => messages().labels.availabilityCodes

const EVENT_COLOR_VALUES: CalendarEventColor[] = ['blue', 'green', 'amber', 'red', 'violet', 'teal']

/** The colours a calendar event can wear, named in the current language, for a colour picker. */
export const eventColors = (): Array<{ value: CalendarEventColor; label: string }> =>
  EVENT_COLOR_VALUES.map((value) => ({ value, label: messages().schedule.eventColors[value] }))

export const rotationLabels = (): Record<RotationMode, string> => messages().labels.rotation

export const lateShiftAnchorLabels = (): Record<LateShiftAnchor, string> => messages().labels.lateShiftAnchor

export const swapStatusLabels = (): Record<SwapStatus, string> => messages().labels.swapStatus

export const shortRoleLabels = (): Record<AssignmentRole, string> => messages().labels.shortRoles

export function cellLabel(
  memberName: string,
  day: {
    service_date: string
    is_day_off: boolean
    holiday_name: string | null
    events?: Array<{ title: string }>
  },
  duties: Array<{ role: AssignmentRole; note?: string }>,
  availability?: AvailabilityKind,
) {
  const t = messages().labels
  const parts = [memberName, formatDay(day.service_date)]
  if (day.is_day_off) parts.push(day.holiday_name ?? t.cell.dayOffRate)
  if (day.events?.length) parts.push(t.cell.events(day.events.map((event) => event.title).join(', ')))
  const names = duties.map(({ role, note }) => [t.roles[role], note].filter(Boolean).join(' '))
  // Two marks read as one visible label ("11–19 S"), which the name repeats
  // so that a voice user can say what the cell shows.
  if (duties.length > 1) parts.push(`${duties.map(({ role }) => t.shortRoles[role]).join(' ')} (${names.join(', ')})`)
  else parts.push(names[0] ?? t.cell.noDuty)
  if (availability) parts.push(t.availability[availability])
  return parts.join(', ')
}

export const scheduleStatusLabels = (): Record<DraftSchedule['status'], string> => messages().labels.scheduleStatus

/** Readable names for the audit trail's action codes. An action outside the
 *  map still shows its raw code rather than nothing. */
export const auditActionLabel = (action: string): string =>
  (messages().labels.auditActions as Record<string, string>)[action] ?? action

/** Older entries of the audit trail carry an English word or a raw role code
 *  baked into the summary (`schedule.override`'s "Override …: primary",
 *  `admin.eligibility_*`'s "eligibility"); this only cleans up what is
 *  rendered, the stored history is unchanged. */
export function humanizeAuditSummary(summary: string): string {
  const t = messages().labels
  return summary
    .replace(/\bOverride\b/g, t.overrideWord)
    .replace(/\bprimary\b/g, t.roles.primary)
    .replace(/\bsecondary\b/g, t.roles.secondary)
    .replace(/\blate_shift\b/g, t.roles.late_shift)
    .replace(/\beligibility\b/g, t.eligibilityWord)
}

/** "Anna" from "Anna Kowalska": how a sentence names a teammate. */
export const firstName = (name: string) => name.split(' ')[0]
