export type UserRole = 'viewer' | 'member' | 'coordinator' | 'admin'
export type AuthSource = 'local' | 'ldap'
export type AssignmentRole = 'primary' | 'secondary' | 'late_shift'
export type RotationMode = 'hybrid' | 'daily' | 'weekly'
export type LateShiftAnchor = 'secondary' | 'primary' | 'independent'

/** What the opt-in seasonal accent may draw: the winter season, or the day's
 *  doodle on the logo mark (`src/accent.ts`). */
export type Accent = 'winter' | 'sparkle' | 'doughnut' | 'heart' | 'egg' | 'flip'

/** Instance settings the interface reads before anyone is logged in. */
export interface PublicConfig {
  ldap_enabled: boolean
  /** Whether the deployment signs people in through single sign-on too; the
   *  login screen offers the SSO button only when it does. */
  sso_enabled: boolean
  /** Product name shown in the rail, on the login screen and in the tab title. */
  app_name: string
  /** Optional second line under the name; empty hides it. */
  app_subtitle: string
  /** The decorations today carries; empty unless the deployment opted in
   *  (ONCALL_ACCENT) and today is one of a pack's days. */
  accent: Accent[]
  /** The release running, as its image was built: `1.2.0`, `1.3.0-rc.1`, or
   *  `dev` for a build from a checkout. */
  version: string
  /** How long the worker keeps audit entries, in days: business events and
   *  routine sign-ins separately; 0 keeps them for ever. The Audit screen
   *  states it so a reader knows where the trail ends. */
  audit_retention_days: number
  login_audit_retention_days: number
  /** How long Undo stays open after a reversible change, in seconds; the
   *  server holds the change's e-mails for as long. `undoable()` takes it. */
  undo_window_seconds: number
}

export interface ShareSession {
  label: string
  starts_on: string
  ends_on: string
  expires_at: string
}

export interface CurrentUser {
  username: string
  display_name: string
  role: UserRole
  has_team_member: boolean
  email: string | null
  /** In the stored form, `+48` and nine digits; the API normalises what is typed. */
  phone: string | null
  share: ShareSession | null
  /** Where this person's own photo is served when the directory may hold
   *  one; null for a local account, a share link or a deployment that reads
   *  no photos. Whether there is one is only known once it is fetched. */
  avatar_url: string | null
}

export interface AccountTokenInfo {
  username: string
  display_name: string
}

export interface RuleViolation {
  rule: string
  message: string
  member_name: string
  days: string[]
}

/** An open number handover: the day's SECONDARY takes the on-call number
 *  from the PRIMARY until `until` (`/forwarding/handover`). */
export interface NumberHandover {
  id: string
  day: string
  from_member_id: string
  from_name: string
  to_member_id: string
  to_name: string
  starts_at: string
  until: string
  /** Who started it; null once their account is gone. */
  started_by_name: string | null
}

export interface OverrideCheck {
  violations: RuleViolation[]
  ends_handover: NumberHandover | null
}

export interface Assignment {
  service_date: string
  role: AssignmentRole
  assignee_name: string
  is_override: boolean
  rule_violations?: RuleViolation[]
}

/** One slot of a batch correction. */
export interface BatchOverrideLine {
  service_date: string
  role: AssignmentRole
  replacement_member_id: string
  /** Take 11–19 along with this anchor role, where a single correction would. */
  with_late_shift?: boolean
}

export interface CurrentDuty {
  role: AssignmentRole
  service_date: string
  assignee_name: string
  member_id: string | null
  contact_email: string | null
  contact_phone: string | null
  coverage_starts_at: string
  coverage_ends_at: string
  is_day_off: boolean
  is_override: boolean
  next_assignee_name: string | null
  next_service_date: string | null
  /** The holder has a leave entry today and still holds the duty. Never
   *  true for a viewer or a share link, who see no availability. */
  on_leave?: boolean
}

export interface PublishedSchedule {
  generated_at: string
  /** At least one visible day comes from a real publication. A non-empty `id`
   *  is not the same thing: imported history fills it too. */
  is_published: boolean
  id: string | null
  version: number | null
  /** When the schedule in force today was published: its name on screen. */
  published_at?: string | null
  starts_on: string | null
  ends_on: string | null
  assignments: Assignment[]
  current: CurrentDuty[]
  today_is_day_off: boolean
  today_holiday_name: string | null
  /** The last day of the most recent publication, also once it has passed. */
  last_published_ends_on?: string | null
}

export type SwapStatus =
  | 'pending_replacement'
  | 'pending_coordinator'
  | 'approved'
  | 'rejected'
  | 'cancelled'

export interface SwapSlot {
  service_date: string
  role: AssignmentRole
}

/** What a request gives of a day: every slot held that day, or the named slot
 *  alone. Without one, the request moves what the 11-19 anchor couples. */
export type SwapScope = 'whole' | 'single'

export interface SwapOption {
  member_id: string
  display_name: string
  /** Soft preference reported for that day; an entry that blocks duty never appears. */
  availability: AvailabilityKind | null
  /** Already holds some role that day. */
  on_duty_that_day: boolean
  /** Slots the request would move - two when the 11-19 anchor couples them. */
  slots?: SwapSlot[]
  /** Rules that rule this candidate out; when set, it is not selectable. */
  blocking_violations?: RuleViolation[]
  /** Hard rules a request to this candidate breaks: it stays selectable, and
   *  the request has to acknowledge them. */
  rule_violations?: RuleViolation[]
  /** Rules the swap bends but does not break; the candidate stays selectable. */
  warning_violations?: RuleViolation[]
  /** What to do instead, set when blocking_violations is non-empty. */
  next_step?: string | null
}

/** A day of the replacement the requester could take in exchange. The three
 *  lists judge the whole exchange, both directions as one move. */
export interface SwapReturnOption extends SwapSlot {
  /** What `in_return` asks with to take `slots`; none on a day with one role. */
  scope?: SwapScope | null
  /** The slots that come back: the whole duty of the day or one role of it. */
  slots: SwapSlot[]
  blocking_violations: RuleViolation[]
  rule_violations: RuleViolation[]
  warning_violations: RuleViolation[]
  /** The other ways to take a day with two roles, each judged the same way;
   *  this one is offered first. */
  parts?: SwapReturnOption[]
}

export interface SwapRequest {
  id: string
  schedule_id: string
  service_date: string
  role: AssignmentRole
  requester_name: string
  replacement_name: string
  requester_member_id?: string
  replacement_member_id?: string
  status: SwapStatus
  note: string | null
  decision_note: string | null
  created_at: string
  slots?: SwapSlot[]
  /** What the requester takes in exchange, its headline slot first; empty
   *  for a one-way hand-over. */
  return_slots?: SwapSlot[]
  /** Rules the swap bends: at creation, and while the request is open. */
  warnings?: RuleViolation[]
  /** Hard rules the swap breaks: on the roster as it is now while the request
   *  is open, as last acknowledged once it is decided. */
  rule_violations?: RuleViolation[]
}

export type AvailabilityKind = 'unavailable' | 'leave' | 'prefer_not' | 'prefer'

/** Roles that "unavailable" and leave entries leave, on one day, with exactly
 *  as many qualified people as the day needs (no reserve) or with fewer. */
export interface Staffing {
  service_date: string
  roles: AssignmentRole[]
  available: number
  needed: number
}

/** A day of a saved entry that is among those leaving the roles without reserve. */
export interface StaffingNote extends Staffing {
  /** Whether a schedule already covers the day. */
  scheduled: boolean
  /** The others away that day who are on leave. */
  also_on_leave: string[]
}

export interface AvailabilityEntry {
  id: string
  kind: AvailabilityKind
  starts_on: string
  ends_on: string
  note: string | null
  created_at: string
  warning?: string | null
  created_by_name?: string | null
  /** In the answer to a save: a notice for whoever saved, never a refusal. */
  staffing?: StaffingNote[]
}

export interface AvailabilityInput {
  kind: AvailabilityKind
  starts_on: string
  ends_on: string
  note?: string
}

export interface AvailabilityRangeInput {
  kind: AvailabilityKind | null
  starts_on: string
  ends_on: string
  note?: string
  /** Names the save for its Undo; the server keeps what the range held. */
  undo_id?: string
}

export interface HistoryImportRow {
  row_number?: number | null
  service_date: string
  role: AssignmentRole
  assignee_name: string
}

export interface HistoryImportError {
  row_number: number | null
  field: string | null
  message: string
}

export interface HistoryImportPreview {
  filename: string
  valid: boolean
  rows: HistoryImportRow[]
  errors: HistoryImportError[]
}

export interface HistoryImportRecord {
  id: string
  name: string
  starts_on: string
  ends_on: string
  rows: number
  created_at: string
}

export interface SchedulingPolicy {
  rotation_mode: RotationMode
  fairness_weight: number
  continuity_weight: number
  preference_weight: number
  late_shift_anchor: LateShiftAnchor
  /** Budget of one solver pass, in seconds (5-300). */
  solve_seconds: number
  /** Hard wall-clock ceiling for a whole generation (several passes). */
  time_budget_seconds: number
  /** Whether a swap the replacement accepted still waits for a coordinator. */
  coordinator_swap_approval_required: boolean
  updated_at: string
}

/** How far a swap request travels once the replacement agrees; every member may read it. */
export interface SwapPolicy {
  coordinator_approval_required: boolean
  /** The on-call role 11-19 travels with, which the form gives whole unless asked otherwise. */
  late_shift_anchor: LateShiftAnchor
}

export interface DraftSchedule {
  id: string
  name: string
  starts_on: string
  ends_on: string
  status: 'draft' | 'proposed' | 'published' | 'superseded'
  version: number
  rotation_mode: RotationMode
  solver_status: string
  /** Lowest deviation spread the solver proved reachable, or null if it never
   *  got past a feasible answer (LOW6-07). */
  acceptance_floor: number | null
  fairness_proven?: boolean
  continuity_gap?: number | null
  assignments: Array<Assignment & { member_id?: string | null }>
  warnings?: ScheduleWarning[]
  /** Assignments landing on a „nie mogę" or leave day; the draft matrix banners them. */
  unavailability_conflicts?: UnavailabilityConflict[]
  uncovered_before?: string[]
  stale_changes_count?: number
}

export interface ScheduleWarning {
  /** 'solver' - what CP-SAT gave up; 'rules' - a hard rule the schedule breaks. */
  source: 'solver' | 'rules'
  message: string
  /** Who breaks the rule and on which days; only a 'rules' warning has them. */
  member_name?: string | null
  days?: string[]
}

export interface UnavailabilityConflict {
  service_date: string
  role: AssignmentRole
  assignee_name: string
}

export interface PublishChange {
  service_date: string
  role: AssignmentRole
  previous_assignee_name: string
  new_assignee_name: string
  source: 'override' | 'approved_swap'
  original_assignee_name: string | null
  reason: string | null
}

export interface PublishPendingSwap {
  id: string
  service_date: string
  role: AssignmentRole
  requester_name: string
  replacement_name: string
  status: 'pending_replacement' | 'pending_coordinator'
}

export interface PublishPreview {
  lost_changes: PublishChange[]
  carried_changes: PublishChange[]
  pending_swaps: PublishPendingSwap[]
  uncovered_before: string[]
  stale_changes_count: number
  rest_violations: RuleViolation[]
}

export interface Eligibility {
  id: string
  role: AssignmentRole
  starts_on: string
  ends_on: string | null
}

export interface TeamMember {
  id: string
  user_id: string | null
  display_name: string
  active_from: string
  active_until: string | null
  eligibility: Eligibility[]
}

export interface AdminUser {
  id: string
  username: string
  personnel_number: string | null
  first_name: string
  last_name: string
  display_name: string
  auth_source: AuthSource
  role: UserRole
  email: string | null
  phone: string | null
  is_active: boolean
  created_at: string
  /**
   * Set while a local account still waits for its first password, whether or
   * not it is enabled; null once activated and for a directory account.
   * `link_expires_at` is in the past once the newest link has expired, and
   * null when no unused link is left.
   */
  pending_activation: { link_expires_at: string | null } | null
}

export interface AdminUserInput {
  username: string
  personnel_number: string | null
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  role: UserRole
}

export type AdminUserUpdate = Partial<Omit<AdminUserInput, 'username'>> & {
  is_active?: boolean
}

export interface ScheduleSummary {
  id: string
  name: string
  starts_on: string
  ends_on: string
  status: DraftSchedule['status']
  version: number
  rotation_mode: RotationMode
  solver_status: string
  assignment_count: number
  /** Slots changed by hand after the solver placed them. */
  override_count: number
  created_at: string | null
}

export interface ScheduleRun {
  id: string
  starts_on: string
  ends_on: string
  status: 'queued' | 'running' | 'completed' | 'failed'
  progress: number
  schedule_id: string | null
  error: string | null
  conflicts: string[] | null
  created_at: string
  /** When a worker took the run off the queue; null while it waits there. */
  started_at: string | null
  /** Solver time budget for this run, in seconds. */
  solve_seconds: number
  /** Active runs claimed before this one; 0 once running, null once finished. */
  queue_position: number | null
  /** Rough wall-clock until this run starts, in seconds; null unless queued. */
  estimated_start_seconds: number | null
  uncovered_before?: string[]
}

export interface SuggestedScheduleRange {
  first_uncovered: string
  starts_on: string
  ends_on: string
}

export interface ScheduleComparison {
  starts_on: string
  ends_on: string
  variants: Array<{
    id: string
    name: string
    rotation_mode: RotationMode
    assignment_count: number
    handovers: number
    max_consecutive_days: number
    load_spread: number
    override_count: number
  }>
}

export interface CalendarData {
  starts_on: string
  ends_on: string
  days: Array<{
    service_date: string
    weekday: string
    is_day_off: boolean
    holiday_name: string | null
    published: boolean
    events: CalendarEventRef[]
  }>
  members: Array<{
    id: string
    display_name: string
    active_from?: string
    active_until?: string | null
    eligibility?: Array<{ role: AssignmentRole; starts_on: string; ends_on: string | null }>
  }>
  team_has_members: boolean
  assignments: Array<Assignment & {
    schedule_id: string
    schedule_version: number
    member_id?: string | null
    change_kind: 'swap' | 'manual_override' | null
  }>
  availability: Array<{
    member_id: string
    kind: AvailabilityKind
    /** The part of the entry inside the calendar's range. */
    starts_on: string
    ends_on: string
    /** The whole entry, which may begin before the range or end after it. */
    entry_starts_on: string
    entry_ends_on: string
    note: string | null
    /** A leave written after its first day: the day it was written and who wrote it. */
    backfilled_on?: string | null
    backfilled_by?: string | null
  }>
  /** The leaves that touch the range, each whole: entries on consecutive days
   *  are one leave, wherever it begins and ends. */
  leaves: Array<{
    member_id: string
    display_name: string
    starts_on: string
    ends_on: string
    /** The Polish working days of the whole leave; the holiday calendar is the API's. */
    working_days: number
    /** The duties the person still holds in it, from the start of the range to
     *  the end of the leave, earliest first. */
    duties: Array<{ service_date: string; role: AssignmentRole }>
  }>
  /** From today on, for coordinators only: who is qualified is theirs to read. */
  staffing?: Staffing[]
}

export type ForwardingMode = 'off' | 'dry_run' | 'live'
export type ForwardingOutcome = 'applied' | 'unchanged' | 'failed' | 'skipped_no_primary' | 'skipped_no_phone' | 'dry_run'

/** The WCO account the worker forwards the on-call number with. The password
 *  is never part of it: `password_set` says whether one is stored. */
export interface ForwardingSettings {
  mode: ForwardingMode
  base_url: string
  vpbx_number: string | null
  username: string | null
  wco_user_id: string | null
  password_set: boolean
  password_changed_at: string | null
  /** Set while a password the worker generated waits for WCO to confirm it. */
  rotation_pending_since: string | null
  /** Set once WCO refused every stored password; the worker stops logging in
   *  until an administrator enters a new one. */
  credentials_invalid_since: string | null
  updated_at: string
}

/** The whole settings form; `password` null keeps the stored one. */
export interface ForwardingSettingsInput {
  mode: ForwardingMode
  base_url: string
  vpbx_number: string | null
  username: string | null
  wco_user_id: string | null
  password: string | null
}

/** Where forwarding stands, as the worker's last pass left it. */
export interface ForwardingState {
  applied_number: string | null
  applied_member_name: string | null
  applied_at: string | null
  desired_number: string | null
  desired_member_name: string | null
  desired_for_day: string | null
  last_attempt_at: string | null
  last_outcome: ForwardingOutcome | null
  last_error: string | null
  failing_since: string | null
  attempts: number
  next_attempt_at: string | null
}

/** Whether WCO already rings where the number should ring now. */
export type SwitchStatus = 'confirmed' | 'switching' | 'failed'

/** One side of the duty day's pair: whether a phone number is set, never the number. */
export interface PairMember {
  name: string
  member_id: string
  /** Whether the reader is this person. */
  is_you: boolean
  has_phone: boolean
}

/** The duty day's PRIMARY and SECONDARY, between whom the number is handed over. */
export interface HandoverPair {
  primary: PairMember
  secondary: PairMember
}

/** Where the on-call number rings now, for every role and share link: names
 *  and roles, never a number. Only `mode` is set while forwarding is off. */
export interface ForwardingNow {
  mode: ForwardingMode
  day: string | null
  /** The end of the duty day: the latest a handover may last. */
  day_ends_at: string | null
  holder_member_id: string | null
  holder_name: string | null
  holder_role: AssignmentRole | null
  handover: NumberHandover | null
  status: SwitchStatus | null
  confirmed_at: string | null
  /**
   * The duty day's pair, which before the reminder hour is the previous
   * calendar day's; only for either of them or a coordinator, who may hand
   * the number over (D1).
   */
  pair: HandoverPair | null
}

export type ConnectionTestOutcome = 'ok' | 'password_expired' | 'login_refused' | 'connection' | 'configuration'

/** One read-only round trip to WCO with the stored settings. */
export interface ConnectionTest {
  outcome: ConnectionTestOutcome
  /** The number WCO forwards to, when it could be read. */
  number: string | null
  /** The failed call and its status, or the configuration error. */
  detail: string | null
}

/** The stored WCO passwords in the clear, answered once to an administrator
 *  who confirmed it is them; `pending` is the one to try first while a
 *  rotation is half done. */
export interface RevealedPasswords {
  current: string
  pending: string | null
  pending_since: string | null
  credentials_invalid_since: string | null
  password_changed_at: string | null
}

export type CalendarEventColor = 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'teal'

export interface CalendarEventRef {
  id: string
  title: string
  color: CalendarEventColor
}

export interface CalendarEvent extends CalendarEventRef {
  starts_on: string
  ends_on: string
  created_at: string
}

export interface CalendarEventInput {
  starts_on: string
  ends_on: string
  title: string
  color: CalendarEventColor
}

export interface MonthlyReportPreview {
  month: string
  days_in_month: number
  staffed_days: number
  rows: Array<{
    /** The row's identity: two members may share a name. */
    member_id: string
    name: string
    primary_workdays: number
    primary_weekends: number
    primary_holidays: number
    secondary_workdays: number
    secondary_weekends: number
    secondary_holidays: number
    oncall_workdays: number
    oncall_weekends: number
    oncall_holidays: number
    /** Primary and secondary duty days on weekends and holidays together. */
    oncall_days_off: number
    /** Every primary and secondary duty day; 11-19 shifts are not duty days. */
    oncall_total: number
    late_shifts: number
    primary_points: number
    secondary_points: number
    total_points: number
  }>
}

export interface ShareLink {
  id: string
  label: string
  starts_on: string
  ends_on: string
  expires_at: string
  created_at: string
  used_at: string | null
  revoked_at: string | null
}

export interface ShareLinkCreated {
  id: string
  url: string
  expires_at: string
}

export interface ShareExchangeResult {
  display_name: string
  role: UserRole
  starts_on: string
  ends_on: string
  expires_at: string
}

export interface FeedToken {
  id: string
  label: string
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

export interface FeedTokenCreated {
  id: string
  url: string
}

export interface FairnessCategory {
  actual: number
  expected: number
  deviation: number
}

export interface FairnessMember {
  member_id: string
  display_name: string
  /** Rotation join date (ISO). Explains a low absolute total that still meets the fair share. */
  active_from: string
  eligible_days: Record<string, number>
  primary: FairnessCategory
  secondary: FairnessCategory
  late_shift: FairnessCategory
  weekends: FairnessCategory
  holidays: FairnessCategory
  total_points: number
  in_criterion?: boolean
}

export interface FairnessOutlier {
  member_id: string
  display_name: string
  deviation: number
}

export interface FairnessLensOutliers {
  lens: string
  highest: FairnessOutlier | null
  lowest: FairnessOutlier | null
}

export interface LensSpread {
  lens: string
  spread: number
  meets_criterion: boolean
}

export interface DraftLensSpread {
  lens: string
  before: number
  after: number
  meets_criterion: boolean
}

export interface FairnessReport {
  as_of: string
  window_start: string
  window_end: string
  totals: Record<string, number>
  members: FairnessMember[]
  late_shift_balanced: boolean
  criterion_points: number
  criterion_met: boolean
  spreads: LensSpread[]
  outliers?: FairnessLensOutliers[]
  latest_publish_end: string | null
}

export interface DraftFairnessImpact {
  schedule_id: string
  schedule_version: number
  baseline_as_of: string
  projected_as_of: string
  baseline_members: FairnessMember[]
  projected_members: FairnessMember[]
  late_shift_balanced: boolean
  criterion_points: number
  criterion_met: boolean
  spreads: DraftLensSpread[]
  acceptance_floor: number | null
}

export interface SwapImpactMember {
  member_id: string
  display_name: string
  before: FairnessMember
  after: FairnessMember
}

/** What a correction would do to the balance of everybody it moves a slot
 *  from or to: the people taking slots first. */
export interface CorrectionImpact {
  service_date: string
  points: number
  window_start: string
  window_end: string
  members: SwapImpactMember[]
}

export interface SwapImpact {
  service_date: string
  role: AssignmentRole
  points: number
  window_start: string
  window_end: string
  requester: SwapImpactMember
  replacement: SwapImpactMember
  /** The day that comes back in an exchange, and what it is worth. */
  return_date?: string | null
  return_points?: number | null
}

export interface FairnessDuty {
  service_date: string
  role: AssignmentRole
  points: number
  is_day_off: boolean
}

export interface AuditEvent {
  id: string
  occurred_at: string
  actor_label: string
  action: string
  entity_type: string | null
  entity_id: string | null
  summary: string
  details: Record<string, unknown> | null
}

/** An error carrying the structured `detail` a hard-rule rejection returns, so
 *  a screen can list the rule, the person and the days instead of only the
 *  one-line message (BLK6-01). */
import { messages, readLanguage } from './i18n'

export class ApiError extends Error {
  status: number
  violations: RuleViolation[]
  nextStep: string | null
  /** Seconds the server asked the caller to wait (`Retry-After`), when it said. */
  retryAfter: number | null = null
  constructor(
    message: string,
    status: number,
    violations: RuleViolation[] = [],
    nextStep: string | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.violations = violations
    this.nextStep = nextStep
  }
}

/** The messages of a field validation error, whose `detail` is a list of
 *  `{loc, msg}`: the first message for each field, each message once, as one
 *  line of sentences. Null when the list carries no message. */
function fieldMessages(detail: unknown[]): string | null {
  const byField = new Map<string, string>()
  for (const item of detail) {
    if (typeof item !== 'object' || item === null) continue
    const { loc, msg } = item as { loc?: unknown; msg?: unknown }
    if (typeof msg !== 'string' || msg.trim() === '') continue
    const field = Array.isArray(loc) ? loc.join('.') : ''
    if (!byField.has(field)) byField.set(field, msg.trim())
  }
  const messages = [...new Set(byField.values())]
  if (messages.length === 0) return null
  if (messages.length === 1) return messages[0]
  return messages.map((message) => (/[.!?]$/.test(message) ? message : `${message}.`)).join(' ')
}

function parseError(body: unknown, status: number): ApiError {
  if (typeof body === 'object' && body !== null && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') return new ApiError(detail, status)
    if (Array.isArray(detail)) {
      return new ApiError(fieldMessages(detail) ?? messages().common.httpError(status), status)
    }
    if (typeof detail === 'object' && detail !== null) {
      const record = detail as Record<string, unknown>
      const message = typeof record.message === 'string' ? record.message : messages().common.httpError(status)
      const violations = Array.isArray(record.violations)
        ? (record.violations as RuleViolation[])
        : []
      const nextStep = typeof record.next_step === 'string' ? record.next_step : null
      return new ApiError(message, status, violations, nextStep)
    }
  }
  return new ApiError(messages().common.httpError(status), status)
}

/** The file's bytes as a `data:` URL, which an `<img>` shows with no object
 *  URL to revoke and which the strict CSP allows. */
function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error(messages().common.imageReadFailed))
    reader.readAsDataURL(blob)
  })
}

/**
 * The interface language travels with every call as `Accept-Language`, so a
 * refusal, a validation message or a holiday name comes back in the words the
 * screen is showing.
 */
const languageHeader = () => ({ 'Accept-Language': readLanguage() })

/**
 * `fetch` that says in the interface language when the server cannot be
 * reached: the browser rejects with its own `TypeError` ("Failed to fetch")
 * before any response exists, so `parseError` never sees it. A cancelled
 * request keeps its `AbortError`, which the query client relies on.
 */
async function reach(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch (error) {
    if (error instanceof TypeError) throw new Error(messages().common.networkError, { cause: error })
    throw error
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await reach(path, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...languageHeader(), ...init?.headers },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const error = parseError(body, response.status)
    const retryAfter = Number(response.headers.get('Retry-After'))
    if (retryAfter > 0) error.retryAfter = retryAfter
    throw error
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

/** A state-changing call: a fresh CSRF token first, then the JSON request. */
async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { csrf_token } = await request<{ csrf_token: string }>('/api/v1/auth/csrf')
  return request<T>(path, {
    method,
    headers: { 'X-CSRF-Token': csrf_token },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

/** Polls one generation run to its end and returns the finished draft.
 *  Shared by starting a generation and by rejoining one after a reload. */
async function followRun(
  runId: string,
  onProgress?: (run: ScheduleRun) => void,
): Promise<DraftSchedule> {
  const current = await request<ScheduleRun>(`/api/v1/scheduling/runs/${runId}`)
  onProgress?.(current)
  if (current.status === 'failed') {
    throw new Error(current.error ?? messages().common.generatorFailed)
  }
  if (current.status === 'completed' && current.schedule_id) {
    return request<DraftSchedule>(`/api/v1/scheduling/${current.schedule_id}`)
  }
  await new Promise((resolve) => window.setTimeout(resolve, 1000))
  return followRun(runId, onProgress)
}

export const api = {
  me: () => request<CurrentUser>('/api/v1/auth/me'),
  /** The one detail a person edits themselves; null clears it. */
  updateMyPhone: (phone: string | null) => send<CurrentUser>('PATCH', '/api/v1/auth/me', { phone }),
  /** The person's own photo from the directory as a data URL, or null when
   *  the directory holds none for them. A directory that cannot answer is an
   *  error, so the caller keeps its fallback either way. */
  ownAvatar: async (url: string): Promise<string | null> => {
    const response = await reach(url, { credentials: 'include', headers: languageHeader() })
    if (response.status === 404) return null
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      throw parseError(body, response.status)
    }
    return asDataUrl(await response.blob())
  },
  publicConfig: () => request<PublicConfig>('/api/v1/config'),
  login: (username: string, password: string) =>
    request<CurrentUser>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: async () => {
    const { csrf_token } = await request<{ csrf_token: string }>('/api/v1/auth/csrf')
    const response = await reach('/api/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRF-Token': csrf_token, ...languageHeader() },
    })
    if (!response.ok) throw new Error(messages().common.logoutFailed(response.status))
  },
  publishedSchedule: () => request<PublishedSchedule>('/api/v1/schedules/published'),
  calendar: (startsOn: string, endsOn: string) =>
    request<CalendarData>(
      `/api/v1/calendar?starts_on=${encodeURIComponent(startsOn)}&ends_on=${encodeURIComponent(endsOn)}`,
    ),
  batchOverrideCheck: (input: {
    batches: Array<{
      schedule_id: string
      assignments: BatchOverrideLine[]
    }>
  }) => send<OverrideCheck>('POST', '/api/v1/calendar/override/batch/check', input),
  batchOverrideImpact: (input: { schedule_id: string; assignments: BatchOverrideLine[] }) =>
    send<CorrectionImpact>('POST', '/api/v1/calendar/override/batch/impact', input),
  batchOverride: (input: {
    schedule_id: string
    expected_version: number
    assignments: BatchOverrideLine[]
    /** At least 10 characters, except for a role swap or a change of roles
     *  of today or later. */
    reason?: string
    /** Required when the batch breaks a hard rule (409 with the violations otherwise). */
    acknowledge_rule_violations?: boolean
    /** `role_swap`: one day's PRIMARY and SECONDARY trade holders, audited and
     *  mailed as „Zamiana ról". `multi_role`: the roles of one day handed over
     *  in one correction, audited and mailed like a single one. */
    kind?: 'correction' | 'role_swap' | 'multi_role'
  }) => send<Assignment[]>('POST', '/api/v1/calendar/override/batch', input),
  calendarEvents: (startsOn: string, endsOn: string) =>
    request<CalendarEvent[]>(
      `/api/v1/calendar/events?starts_on=${encodeURIComponent(startsOn)}&ends_on=${encodeURIComponent(endsOn)}`,
    ),
  createCalendarEvent: (input: CalendarEventInput) =>
    send<CalendarEvent>('POST', '/api/v1/calendar/events', input),
  updateCalendarEvent: ({ id, ...input }: { id: string } & Partial<CalendarEventInput>) =>
    send<CalendarEvent>('PATCH', `/api/v1/calendar/events/${id}`, input),
  deleteCalendarEvent: (id: string) => send<void>('DELETE', `/api/v1/calendar/events/${id}`),
  availability: () => request<AvailabilityEntry[]>('/api/v1/availability/me'),
  createAvailability: (input: AvailabilityInput) =>
    send<AvailabilityEntry>('POST', '/api/v1/availability/me', input),
  replaceAvailabilityRange: (input: AvailabilityRangeInput) =>
    send<AvailabilityEntry | null>('PUT', '/api/v1/availability/me/range', input),
  undoAvailabilityRange: (undoId: string) =>
    send<void>('POST', `/api/v1/availability/me/range/undo/${undoId}`),
  deleteAvailability: (id: string) => send<void>('DELETE', `/api/v1/availability/me/${id}`),
  memberAvailability: (memberId: string) =>
    request<AvailabilityEntry[]>(`/api/v1/availability/members/${memberId}`),
  createMemberAvailability: (memberId: string, input: AvailabilityInput) =>
    send<AvailabilityEntry>('POST', `/api/v1/availability/members/${memberId}`, input),
  replaceMemberAvailabilityRange: (memberId: string, input: AvailabilityRangeInput) =>
    send<AvailabilityEntry | null>('PUT', `/api/v1/availability/members/${memberId}/range`, input),
  undoMemberAvailabilityRange: (memberId: string, undoId: string) =>
    send<void>('POST', `/api/v1/availability/members/${memberId}/range/undo/${undoId}`),
  deleteMemberAvailability: (memberId: string, id: string) =>
    send<void>('DELETE', `/api/v1/availability/members/${memberId}/${id}`),
  previewHistory: async (file: File) => {
    const { csrf_token } = await request<{ csrf_token: string }>('/api/v1/auth/csrf')
    const form = new FormData()
    form.append('file', file)
    const response = await reach('/api/v1/history/preview', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRF-Token': csrf_token, ...languageHeader() },
      body: form,
    })
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null)
      throw parseError(body, response.status)
    }
    return response.json() as Promise<HistoryImportPreview>
  },
  commitHistory: (preview: HistoryImportPreview) =>
    send<{ schedule_id: string; imported_rows: number }>('POST', '/api/v1/history/commit', {
      filename: preview.filename,
      rows: preview.rows,
    }),
  historyImports: () => request<HistoryImportRecord[]>('/api/v1/history/imports'),
  schedulingPolicy: () => request<SchedulingPolicy>('/api/v1/scheduling/policy'),
  suggestedScheduleRange: () =>
    request<SuggestedScheduleRange>('/api/v1/scheduling/suggested-range'),
  updateSchedulingPolicy: (input: {
    rotation_mode: RotationMode
    fairness_weight?: number
    continuity_weight?: number
    preference_weight?: number
    late_shift_anchor?: LateShiftAnchor
    solve_seconds?: number
    coordinator_swap_approval_required?: boolean
  }) => send<SchedulingPolicy>('PUT', '/api/v1/scheduling/policy', input),
  generateSchedule: async (
    input: { starts_on: string; ends_on: string },
    onProgress?: (run: ScheduleRun) => void,
  ) => {
    const run = await send<ScheduleRun>('POST', '/api/v1/scheduling/runs', input)
    onProgress?.(run)
    return followRun(run.id, onProgress)
  },
  /** Runs of this coordinator still in flight, so a reload can rejoin one. */
  activeRuns: () => request<ScheduleRun[]>('/api/v1/scheduling/runs'),
  followRun,
  draftSchedules: () => request<ScheduleSummary[]>('/api/v1/scheduling/drafts'),
  compareSchedules: (leftId: string, rightId: string) =>
    request<ScheduleComparison>(
      `/api/v1/scheduling/compare?left_id=${encodeURIComponent(leftId)}&right_id=${encodeURIComponent(rightId)}`,
    ),
  schedule: (id: string) => request<DraftSchedule>(`/api/v1/scheduling/${id}`),
  deleteSchedule: (id: string) => send<void>('DELETE', `/api/v1/scheduling/${id}`),
  /** Hands roles of one draft day over as one decision: one person taking
   *  one or more roles, or two people trading places. */
  overrideDraft: async (input: {
    id: string
    expected_version: number
    service_date: string
    assignments: Array<{ role: AssignmentRole; replacement_member_id: string }>
  }) => {
    const { id, ...body } = input
    return send<DraftSchedule>('POST', `/api/v1/scheduling/${id}/override`, body)
  },
  draftFairnessImpact: (id: string, version: number) =>
    request<DraftFairnessImpact>(
      `/api/v1/scheduling/${id}/fairness-impact?version=${version}`,
    ),
  proposeSchedule: ({ id, expectedVersion }: { id: string; expectedVersion: number }) =>
    send<DraftSchedule>('POST', `/api/v1/scheduling/${id}/propose`, { expected_version: expectedVersion }),
  withdrawSchedule: ({ id, expectedVersion }: { id: string; expectedVersion: number }) =>
    send<DraftSchedule>('POST', `/api/v1/scheduling/${id}/withdraw`, { expected_version: expectedVersion }),
  publishPreview: (id: string) =>
    request<PublishPreview>(`/api/v1/scheduling/${id}/publish-preview`),
  publishSchedule: ({
    id,
    expectedVersion,
    acknowledgeLostChanges = false,
    acknowledgeGap = false,
    acknowledgeRestViolations = false,
    changeResolutions = {},
  }: {
    id: string
    expectedVersion: number
    acknowledgeLostChanges?: boolean
    acknowledgeGap?: boolean
    acknowledgeRestViolations?: boolean
    changeResolutions?: Record<string, 'draft' | 'change'>
  }) =>
    send<DraftSchedule>('POST', `/api/v1/scheduling/${id}/publish`, {
      expected_version: expectedVersion,
      acknowledge_lost_changes: acknowledgeLostChanges,
      acknowledge_gap: acknowledgeGap,
      acknowledge_rest_violations: acknowledgeRestViolations,
      change_resolutions: changeResolutions,
    }),
  swaps: (params: { status?: SwapStatus[]; limit?: number; offset?: number } = {}) => {
    const search = new URLSearchParams()
    params.status?.forEach((value) => search.append('status', value))
    if (params.limit) search.set('limit', String(params.limit))
    if (params.offset) search.set('offset', String(params.offset))
    const query = search.toString()
    return request<SwapRequest[]>(`/api/v1/swaps${query ? `?${query}` : ''}`)
  },
  swapPolicy: () => request<SwapPolicy>('/api/v1/swaps/policy'),
  /** `inReturn` projects an exchange; `scope` is what the swap gives of the
   *  day and `returnScope` what it takes of the day in return; `correction` a
   *  coordinator's correction, which moves 11-19 with its anchor role only. */
  swapImpact: (
    serviceDate: string,
    role: AssignmentRole,
    replacementMemberId: string,
    { inReturn, scope, returnScope }: {
      inReturn?: SwapSlot
      scope?: SwapScope
      returnScope?: SwapScope
    } = {},
  ) =>
    request<SwapImpact>(
      `/api/v1/swaps/impact?service_date=${encodeURIComponent(serviceDate)}`
      + `&role=${role}&replacement_member_id=${encodeURIComponent(replacementMemberId)}`
      + (inReturn ? `&return_date=${encodeURIComponent(inReturn.service_date)}&return_role=${inReturn.role}` : '')
      + (inReturn && returnScope ? `&return_scope=${returnScope}` : '')
      + (scope ? `&scope=${scope}` : ''),
    ),
  swapOptions: (serviceDate: string, role: AssignmentRole, scope?: SwapScope) =>
    request<SwapOption[]>(
      `/api/v1/swaps/options?service_date=${encodeURIComponent(serviceDate)}&role=${role}`
      + (scope ? `&scope=${scope}` : ''),
    ),
  swapReturnOptions: (serviceDate: string, role: AssignmentRole, replacementMemberId: string, scope?: SwapScope) =>
    request<SwapReturnOption[]>(
      `/api/v1/swaps/return-options?service_date=${encodeURIComponent(serviceDate)}`
      + `&role=${role}&replacement_member_id=${encodeURIComponent(replacementMemberId)}`
      + (scope ? `&scope=${scope}` : ''),
    ),
  createSwap: (input: {
    schedule_id: string
    service_date: string
    role: AssignmentRole
    replacement_member_id: string
    note?: string
    acknowledge_rule_violations?: boolean
    /** The duty of the replacement taken in exchange, and what of its day. */
    in_return?: SwapSlot & { scope?: SwapScope }
    scope?: SwapScope
  }) => send<SwapRequest>('POST', '/api/v1/swaps', input),
  /** `acknowledge`: the person deciding has seen the hard rules the swap breaks. */
  acceptSwap: ({ id, acknowledge }: { id: string; acknowledge: boolean }) =>
    send<SwapRequest>('POST', `/api/v1/swaps/${id}/accept`, { acknowledge_rule_violations: acknowledge }),
  approveSwap: ({ id, acknowledge }: { id: string; acknowledge: boolean }) =>
    send<SwapRequest>('POST', `/api/v1/swaps/${id}/approve`, { acknowledge_rule_violations: acknowledge }),
  rejectSwap: ({ id, reason }: { id: string; reason: string }) =>
    send<SwapRequest>('POST', `/api/v1/swaps/${id}/reject`, { reason }),
  cancelSwap: ({ id, reason }: { id: string; reason: string }) =>
    send<SwapRequest>('POST', `/api/v1/swaps/${id}/cancel`, { reason }),
  createShareLink: (input: {
    label: string
    starts_on: string
    ends_on: string
    expires_days: number
  }) => send<ShareLinkCreated>('POST', '/api/v1/admin/share-links', input),
  shareLinks: () => request<ShareLink[]>('/api/v1/admin/share-links'),
  revokeShareLink: (id: string) => send<void>('DELETE', `/api/v1/admin/share-links/${id}`),
  createShareLinkFeed: (linkId: string) =>
    send<FeedTokenCreated>('POST', `/api/v1/admin/share-links/${linkId}/feed`),
  exchangeShare: (token: string) =>
    request<ShareExchangeResult>('/api/v1/share/exchange', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  createFeed: (label: string) => send<FeedTokenCreated>('POST', '/api/v1/calendar/feeds', { label }),
  feeds: () => request<FeedToken[]>('/api/v1/calendar/feeds'),
  revokeFeed: (id: string) => send<void>('DELETE', `/api/v1/calendar/feeds/${id}`),
  fairness: (asOf?: string) =>
    request<FairnessReport>(`/api/v1/fairness${asOf ? `?as_of=${asOf}` : ''}`),
  fairnessDuties: (memberId: string, asOf?: string) =>
    request<FairnessDuty[]>(
      `/api/v1/fairness/duties?member_id=${encodeURIComponent(memberId)}${asOf ? `&as_of=${asOf}` : ''}`,
    ),
  monthlyReport: async (month: string) => {
    const response = await reach(
      `/api/v1/reports/monthly.csv?month=${encodeURIComponent(month)}`,
      { credentials: 'include', headers: languageHeader() },
    )
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null)
      throw parseError(body, response.status)
    }
    return response.blob()
  },
  monthlyReportPreview: (month: string) =>
    request<MonthlyReportPreview>(
      `/api/v1/reports/monthly?month=${encodeURIComponent(month)}`,
    ),
  adminUsers: () => request<AdminUser[]>('/api/v1/admin/users'),
  team: () => request<TeamMember[]>('/api/v1/team'),
  createAdminUser: (input: AdminUserInput) =>
    send<{ user: AdminUser; activation_url: string }>('POST', '/api/v1/admin/users', input),
  updateAdminUser: ({ id, input }: { id: string; input: AdminUserUpdate }) =>
    send<AdminUser>('PATCH', `/api/v1/admin/users/${id}`, input),
  deleteAdminUser: (id: string) => send<void>('DELETE', `/api/v1/admin/users/${id}`),
  issuePasswordReset: (id: string) =>
    send<{ url: string; expires_at: string }>('POST', `/api/v1/admin/users/${id}/reset`),
  reissueActivation: (id: string) =>
    send<{ url: string; expires_at: string }>('POST', `/api/v1/admin/users/${id}/activation`),
  createTeamMember: (input: { user_id: string; active_from: string }) =>
    send<TeamMember>('POST', '/api/v1/admin/team-members', input),
  updateTeamMember: ({ id, input }: {
    id: string; input: { active_from?: string; active_until?: string | null }
  }) => send<TeamMember>('PATCH', `/api/v1/admin/team-members/${id}`, input),
  createEligibility: ({ memberId, input }: {
    memberId: string
    input: { role: AssignmentRole; starts_on: string; ends_on: string | null }
  }) => send<Eligibility>('POST', `/api/v1/admin/team-members/${memberId}/eligibility`, input),
  updateEligibility: ({ id, input }: {
    id: string; input: { starts_on?: string; ends_on?: string | null }
  }) => send<Eligibility>('PATCH', `/api/v1/admin/eligibility/${id}`, input),
  deleteEligibility: (id: string) => send<void>('DELETE', `/api/v1/admin/eligibility/${id}`),
  activateAccount: (token: string, password: string) =>
    request<void>('/api/v1/auth/activate', {
      method: 'POST', body: JSON.stringify({ token, password }),
    }),
  resetPassword: (token: string, password: string) =>
    request<void>('/api/v1/auth/reset', {
      method: 'POST', body: JSON.stringify({ token, password }),
    }),
  passwordTokenInfo: (token: string, kind: 'activation' | 'password_reset') =>
    request<AccountTokenInfo>(
      `/api/v1/auth/password-token?token=${encodeURIComponent(token)}&kind=${kind}`,
    ),
  forwardingSettings: () => request<ForwardingSettings>('/api/v1/admin/forwarding/settings'),
  updateForwardingSettings: (input: ForwardingSettingsInput) =>
    send<ForwardingSettings>('PUT', '/api/v1/admin/forwarding/settings', input),
  forwardingState: () => request<ForwardingState>('/api/v1/admin/forwarding/state'),
  testForwardingConnection: () => send<ConnectionTest>('POST', '/api/v1/admin/forwarding/test'),
  /** The administrator's own sign-in password confirms it is them. */
  revealForwardingPassword: (password: string) =>
    send<RevealedPasswords>('POST', '/api/v1/admin/forwarding/password/reveal', { password }),
  forwardingNow: () => request<ForwardingNow>('/api/v1/forwarding/now'),
  startHandover: (until: string) => send<NumberHandover>('POST', '/api/v1/forwarding/handover', { until }),
  endHandover: (id: string) => send<void>('DELETE', `/api/v1/forwarding/handover/${id}`),
  auditEvents: (params: {
    action?: string; actor?: string; q?: string; starts_on?: string; ends_on?: string
    include_logins?: boolean; limit?: number; offset?: number
  }) => {
    const search = new URLSearchParams()
    if (params.action) search.set('action', params.action)
    if (params.actor) search.set('actor', params.actor)
    if (params.q) search.set('q', params.q)
    if (params.starts_on) search.set('starts_on', params.starts_on)
    if (params.ends_on) search.set('ends_on', params.ends_on)
    if (params.include_logins) search.set('include_logins', 'true')
    search.set('limit', String(params.limit ?? 100))
    search.set('offset', String(params.offset ?? 0))
    return request<AuditEvent[]>(`/api/v1/admin/audit?${search}`)
  },
}
