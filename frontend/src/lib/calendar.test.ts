import { describe, expect, it } from 'vitest'
import { CalendarData } from '../api'
import {
  assignmentsByCell,
  availabilityDutyConflicts,
  blocksDuty,
  coverageGaps,
  hasDutyInRange,
  isCurrentAssignee,
  memberGroup,
  memberGroupLabels,
  monthGroups,
  orderMembers,
  roleSwapLines,
  roleSwapOf,
  lateShiftLink,
  staffChanges,
  staffingCandidates,
  staffingRuns,
  startsWeek,
} from './calendar'

const day = (service_date: string, weekday: string, is_day_off = false) =>
  ({ service_date, weekday, is_day_off, holiday_name: null, published: true, events: [] })

const assignment = (service_date: string, role: 'primary' | 'secondary' | 'late_shift', assignee_name: string) => ({
  service_date,
  role,
  assignee_name,
  is_override: false,
  schedule_id: 's1',
  schedule_version: 1,
  change_kind: null,
})

const data = (over: Partial<CalendarData> = {}): CalendarData => ({
  starts_on: '2026-09-01',
  ends_on: '2026-09-02',
  days: [day('2026-09-01', 'wt'), day('2026-09-02', 'śr')],
  members: [{ id: 'm1', display_name: 'Anna' }],
  team_has_members: true,
  leaves: [],
  assignments: [],
  availability: [],
  ...over,
})

describe('assignmentsByCell', () => {
  it('lists the roles of one cell in role order whatever order the payload came in', () => {
    const cells = assignmentsByCell([
      assignment('2026-09-14', 'late_shift', 'Anna Kowalska'),
      assignment('2026-09-14', 'primary', 'Marek Nowak'),
      assignment('2026-09-14', 'secondary', 'Anna Kowalska'),
    ])
    expect(cells.get('2026-09-14|Anna Kowalska')!.map((item) => item.role)).toEqual(['secondary', 'late_shift'])
    expect(cells.get('2026-09-14|Marek Nowak')!.map((item) => item.role)).toEqual(['primary'])
  })
})

describe('coverageGaps', () => {
  it('reports a day with nobody on primary or secondary', () => {
    expect(coverageGaps(data())).toEqual([
      { service_date: '2026-09-01', missing: ['primary', 'secondary'] },
      { service_date: '2026-09-02', missing: ['primary', 'secondary'] },
    ])
  })

  it('reports only the role that is actually missing', () => {
    const gaps = coverageGaps(data({
      assignments: [
        assignment('2026-09-01', 'primary', 'Anna'),
        assignment('2026-09-02', 'primary', 'Anna'),
        assignment('2026-09-02', 'secondary', 'Marek'),
      ],
    }))
    expect(gaps).toEqual([{ service_date: '2026-09-01', missing: ['secondary'] }])
  })

  it('does not treat a missing 11-19 shift as a coverage gap', () => {
    // The late shift only exists on working days (archive/docs/PLAN.md §3).
    const gaps = coverageGaps(data({
      assignments: [
        assignment('2026-09-01', 'primary', 'Anna'),
        assignment('2026-09-01', 'secondary', 'Marek'),
        assignment('2026-09-02', 'primary', 'Anna'),
        assignment('2026-09-02', 'secondary', 'Marek'),
      ],
    }))
    expect(gaps).toEqual([])
  })
})

describe('orderMembers', () => {
  it('puts the signed-in person first, then people on duty, then the rest', () => {
    const members = [
      { id: '1', display_name: 'Ola' },
      { id: '2', display_name: 'Anna' },
      { id: '3', display_name: 'Piotr' },
    ]
    const ordered = orderMembers(members, [assignment('2026-09-01', 'primary', 'Piotr')], 'Ola')
    expect(ordered.map((m) => m.display_name)).toEqual(['Ola', 'Piotr', 'Anna'])
  })

  it('sorts the idle remainder using Polish collation', () => {
    const members = [
      { id: '1', display_name: 'Zofia' },
      { id: '2', display_name: 'Ćma' },
      { id: '3', display_name: 'Adam' },
    ]
    const ordered = orderMembers(members, [], 'Nikt')
    expect(ordered.map((m) => m.display_name)).toEqual(['Adam', 'Ćma', 'Zofia'])
  })
})

describe('hasDutyInRange', () => {
  it('separates people with and without duties', () => {
    const assignments = [assignment('2026-09-01', 'primary', 'Anna')]
    expect(hasDutyInRange({ id: '1', display_name: 'Anna' }, assignments)).toBe(true)
    expect(hasDutyInRange({ id: '2', display_name: 'Marek' }, assignments)).toBe(false)
  })
})

describe('isCurrentAssignee', () => {
  it('matches by identity and falls back to the legacy label', () => {
    const member = { id: 'm1', display_name: 'Anna' }
    expect(isCurrentAssignee(member, { ...assignment('2026-09-01', 'primary', 'Stara nazwa'), member_id: 'm1' })).toBe(true)
    expect(isCurrentAssignee(member, assignment('2026-09-01', 'primary', 'Anna'))).toBe(true)
    expect(isCurrentAssignee(member, assignment('2026-09-01', 'primary', 'Marek'))).toBe(false)
  })
})

describe('blocksDuty', () => {
  it('holds for "unavailable" and leave, and for nothing else', () => {
    expect((['unavailable', 'leave', 'prefer_not', 'prefer', 'clear', null, undefined] as const).map(blocksDuty))
      .toEqual([true, true, false, false, false, false, false])
  })
})

describe('availabilityDutyConflicts', () => {
  const on = (kind: CalendarData['availability'][number]['kind']) => data({
    assignments: [assignment('2026-09-01', 'primary', 'Anna')],
    availability: [{ member_id: 'm1', kind, starts_on: '2026-09-01', ends_on: '2026-09-02', entry_starts_on: '2026-09-01', entry_ends_on: '2026-09-02', note: null }],
  })

  it.each(['unavailable', 'leave'] as const)('finds a duty on a day its holder marked "%s", with the entry it collides with', (kind) => {
    expect(availabilityDutyConflicts(on(kind))).toEqual([{
      member_id: 'm1',
      display_name: 'Anna',
      service_date: '2026-09-01',
      role: 'primary',
      note: null,
      kind,
      entry_starts_on: '2026-09-01',
      entry_ends_on: '2026-09-02',
      whole: true,
    }])
  })

  it.each([
    ['begins before the range', '2026-08-28', '2026-09-02'],
    ['ends after the range', '2026-09-01', '2026-09-09'],
  ])('gives the whole dates of an entry that %s and says the range does not hold it all', (_, entry_starts_on, entry_ends_on) => {
    const calendar = on('leave')
    const [conflict] = availabilityDutyConflicts({ ...calendar, availability: [{ ...calendar.availability[0], entry_starts_on, entry_ends_on }] })
    expect(conflict).toMatchObject({ entry_starts_on, entry_ends_on, whole: false })
  })

  it('leaves a duty on a day of a soft preference alone', () => {
    expect(availabilityDutyConflicts(on('prefer_not'))).toEqual([])
  })
})

describe('monthGroups', () => {
  it('collapses contiguous days into labelled month spans', () => {
    const groups = monthGroups([
      day('2026-09-29', 'wt'), day('2026-09-30', 'śr'),
      day('2026-10-01', 'czw'), day('2026-10-02', 'pt'), day('2026-10-03', 'sob'),
    ])
    expect(groups).toEqual([
      { key: '2026-09', label: 'wrzesień 2026', shortLabel: 'wrz 2026', span: 2 },
      { key: '2026-10', label: 'październik 2026', shortLabel: 'paź 2026', span: 3 },
    ])
  })

  it('spans the whole range when it sits inside one month', () => {
    expect(monthGroups([day('2026-09-01', 'wt'), day('2026-09-02', 'śr')]))
      .toEqual([{ key: '2026-09', label: 'wrzesień 2026', shortLabel: 'wrz 2026', span: 2 }])
  })
})

describe('startsWeek', () => {
  it('marks Mondays only', () => {
    expect(startsWeek(day('2026-09-07', 'pon'))).toBe(true)
    expect(startsWeek(day('2026-09-08', 'wt'))).toBe(false)
  })
})

describe('staffingCandidates (MED6-03)', () => {
  const roster = (over: Partial<CalendarData> = {}) => data({
    members: [
      { id: 'm1', display_name: 'Anna' },
      { id: 'm2', display_name: 'Bartek' },
      { id: 'm3', display_name: 'Celina' },
    ],
    ...over,
  })

  it('offers every in-rotation person, current assignee last and disabled', () => {
    const calendar = roster({
      assignments: [{ ...assignment('2026-09-01', 'primary', 'Anna'), member_id: 'm1' }],
    })
    const result = staffingCandidates(calendar, '2026-09-01', ['primary'])

    expect(result.map((item) => item.display_name)).toEqual(['Bartek', 'Celina', 'Anna'])
    expect(result.find((item) => item.id === 'm1')?.disabledReason).toBe('już pełni tę rolę tego dnia')
    expect(result.find((item) => item.id === 'm2')?.disabledReason).toBeUndefined()
  })

  it.each(['unavailable', 'leave'] as const)('disables a person whose entry that day is "%s"', (kind) => {
    const calendar = roster({
      availability: [{
        member_id: 'm2',
        kind,
        starts_on: '2026-09-01',
        ends_on: '2026-09-01',
        entry_starts_on: '2026-09-01',
        entry_ends_on: '2026-09-01',
        note: null,
      }],
    })
    const bartek = staffingCandidates(calendar, '2026-09-01', ['primary'])
      .find((item) => item.id === 'm2')
    expect(bartek?.disabledReason).toBe('niedostępna tego dnia')
  })

  it('disables a person already holding the opposite on-call role', () => {
    const calendar = roster({
      assignments: [{ ...assignment('2026-09-01', 'secondary', 'Celina'), member_id: 'm3' }],
    })
    const celina = staffingCandidates(calendar, '2026-09-01', ['primary'])
      .find((item) => item.id === 'm3')
    expect(celina?.disabledReason).toBe('ma już drugi on-call tego dnia')
  })

  it('does not treat the opposite-role clash as a blocker for the 11-19 shift', () => {
    const calendar = roster({
      assignments: [{ ...assignment('2026-09-01', 'primary', 'Celina'), member_id: 'm3' }],
    })
    const celina = staffingCandidates(calendar, '2026-09-01', ['late_shift'])
      .find((item) => item.id === 'm3')
    expect(celina?.disabledReason).toBeUndefined()
  })

  it('drops people whose rotation window does not cover the day', () => {
    const calendar = roster({
      members: [
        { id: 'm1', display_name: 'Anna', active_from: '2026-01-01' },
        { id: 'm2', display_name: 'Bartek', active_from: '2026-09-15' },
        { id: 'm3', display_name: 'Celina', active_from: '2026-01-01', active_until: '2026-08-31' },
      ],
    })
    expect(staffingCandidates(calendar, '2026-09-01', ['primary']).map((item) => item.id))
      .toEqual(['m1'])
  })

  it('disables a person without eligibility for the selected role', () => {
    const calendar = roster({
      members: [
        {
          id: 'm2', display_name: 'Bartek', active_from: '2026-01-01',
          eligibility: [{ role: 'secondary', starts_on: '2026-01-01', ends_on: null }],
        },
      ],
    })
    expect(
      staffingCandidates(calendar, '2026-09-01', ['primary'])[0].disabledReason,
    ).toBe('nie ma uprawnień do roli')
  })
})

describe('coverageGaps and the rotation window', () => {
  const members = [
    { id: 'm1', display_name: 'Anna', active_from: '2026-09-02' },
    { id: 'm2', display_name: 'Marek', active_until: '2026-09-01' },
    { id: 'm3', display_name: 'Ola', active_from: '2026-09-01', active_until: '2026-09-01' },
  ]
  const held = (service_date: string, role: 'primary' | 'secondary', member_id: string) =>
    ({ ...assignment(service_date, role, 'x'), member_id })

  it('counts only a slot held by a known person inside their rotation window', () => {
    const gaps = coverageGaps(data({
      members,
      assignments: [
        held('2026-09-01', 'primary', 'm1'), // before Anna joined
        held('2026-09-01', 'secondary', 'm3'), // Ola's only day
        held('2026-09-02', 'primary', 'm2'), // after Marek left
        held('2026-09-02', 'secondary', 'gone'), // nobody the calendar knows
      ],
    }))
    expect(gaps).toEqual([
      { service_date: '2026-09-01', missing: ['primary'] },
      { service_date: '2026-09-02', missing: ['primary', 'secondary'] },
    ])
  })

  it('counts a person with no window at all', () => {
    const gaps = coverageGaps(data({
      days: [day('2026-09-01', 'wt')],
      assignments: [held('2026-09-01', 'primary', 'm1'), held('2026-09-01', 'secondary', 'm1')],
    }))
    expect(gaps).toEqual([])
  })
})

describe('orderMembers with the signed-in person later in the list', () => {
  it('still puts them first, and people on duty before the idle', () => {
    const members = [
      { id: '1', display_name: 'Anna' },
      { id: '2', display_name: 'Bartek' },
      { id: '3', display_name: 'Ola' },
    ]
    const ordered = orderMembers(members, [assignment('2026-09-01', 'primary', 'Bartek')], 'Ola')
    expect(ordered.map((m) => m.display_name)).toEqual(['Ola', 'Bartek', 'Anna'])
    const reversed = orderMembers([...members].reverse(), [assignment('2026-09-01', 'primary', 'Bartek')], 'Ola')
    expect(reversed.map((m) => m.display_name)).toEqual(['Ola', 'Bartek', 'Anna'])
  })

  it('puts a person on duty before an idle one whatever order they arrive in', () => {
    const duty = [assignment('2026-09-01', 'primary', 'Zofia')]
    const idleFirst = [{ id: '1', display_name: 'Anna' }, { id: '2', display_name: 'Zofia' }]
    expect(orderMembers(idleFirst, duty, 'Nikt').map((m) => m.display_name)).toEqual(['Zofia', 'Anna'])
    expect(orderMembers([...idleFirst].reverse(), duty, 'Nikt').map((m) => m.display_name))
      .toEqual(['Zofia', 'Anna'])
  })
})

describe('memberGroup', () => {
  it('names the group each row is captioned under', () => {
    const assignments = [assignment('2026-09-01', 'primary', 'Piotr')]
    expect(memberGroup({ id: '1', display_name: 'Ola' }, assignments, 'Ola')).toBe('you')
    expect(memberGroup({ id: '2', display_name: 'Piotr' }, assignments, 'Ola')).toBe('on_duty')
    expect(memberGroup({ id: '3', display_name: 'Anna' }, assignments, 'Ola')).toBe('rest')
  })

  it('has a caption for the on-duty and idle groups', () => {
    const labels = memberGroupLabels()
    expect(Object.keys(labels).sort()).toEqual(['on_duty', 'rest'])
    expect(labels.on_duty).not.toBe(labels.rest)
  })
})

describe('availabilityDutyConflicts beyond the roster', () => {
  it('skips a slot whose holder the calendar cannot name', () => {
    const calendar = data({
      assignments: [
        assignment('2026-09-01', 'primary', 'Nieznany'),
        { ...assignment('2026-09-01', 'secondary', 'Były'), member_id: 'gone' },
      ],
      availability: [{
        member_id: 'gone', kind: 'unavailable', starts_on: '2026-09-01', ends_on: '2026-09-01', entry_starts_on: '2026-09-01', entry_ends_on: '2026-09-01', note: null,
      }],
    })
    expect(availabilityDutyConflicts(calendar)).toEqual([])
  })

  it('ignores a soft preference and a day outside the entry', () => {
    const calendar = data({
      assignments: [assignment('2026-09-01', 'primary', 'Anna'), assignment('2026-09-02', 'primary', 'Anna')],
      availability: [
        { member_id: 'm1', kind: 'prefer_not', starts_on: '2026-09-01', ends_on: '2026-09-01', entry_starts_on: '2026-09-01', entry_ends_on: '2026-09-01', note: null },
        { member_id: 'm1', kind: 'unavailable', starts_on: '2026-09-03', ends_on: '2026-09-04', entry_starts_on: '2026-09-03', entry_ends_on: '2026-09-04', note: null },
      ],
    })
    expect(availabilityDutyConflicts(calendar)).toEqual([])
  })
})

describe('staffingCandidates for the secondary role', () => {
  it('disables whoever holds primary that day and honours eligibility end dates', () => {
    const calendar = data({
      members: [
        { id: 'm1', display_name: 'Anna' },
        {
          id: 'm2', display_name: 'Bartek',
          eligibility: [{ role: 'secondary', starts_on: '2026-01-01', ends_on: '2026-08-31' }],
        },
        {
          id: 'm3', display_name: 'Celina',
          eligibility: [{ role: 'secondary', starts_on: '2026-01-01', ends_on: '2026-12-31' }],
        },
      ],
      assignments: [{ ...assignment('2026-09-01', 'primary', 'Anna'), member_id: 'm1' }],
    })
    const reasons = Object.fromEntries(staffingCandidates(calendar, '2026-09-01', ['secondary'])
      .map((item) => [item.display_name, item.disabledReason]))
    expect(reasons).toEqual({
      Anna: 'ma już drugi on-call tego dnia',
      Bartek: 'nie ma uprawnień do roli',
      Celina: undefined,
    })
  })
})

describe('roleSwapOf (P6)', () => {
  const members = [
    { id: 'm1', display_name: 'Anna' },
    { id: 'm2', display_name: 'Marek', eligibility: [
      { role: 'primary' as const, starts_on: '2026-01-01', ends_on: null },
      { role: 'secondary' as const, starts_on: '2026-01-01', ends_on: null },
      { role: 'late_shift' as const, starts_on: '2026-01-01', ends_on: '2026-08-31' },
    ] },
  ]
  const pair = (over: Partial<CalendarData> = {}) => data({
    members,
    assignments: [
      assignment('2026-09-01', 'primary', 'Anna'),
      assignment('2026-09-01', 'secondary', 'Marek'),
      assignment('2026-09-01', 'late_shift', 'Marek'),
    ],
    ...over,
  })

  it('offers 11–19 with the anchor role of its holder, eligible or not', () => {
    expect(roleSwapOf(pair(), '2026-09-01', 'secondary')).toEqual({
      primary: { id: 'm1', name: 'Anna' },
      secondary: { id: 'm2', name: 'Marek' },
      refused: {},
      lateShift: { anchor: 'secondary', from: { id: 'm2', name: 'Marek' }, to: { id: 'm1', name: 'Anna' }, eligible: true },
    })
    const anchoredToPrimary = pair({ assignments: [
      assignment('2026-09-01', 'primary', 'Anna'),
      assignment('2026-09-01', 'secondary', 'Marek'),
      assignment('2026-09-01', 'late_shift', 'Anna'),
    ] })
    // Marek's 11–19 eligibility ended before the day.
    expect(roleSwapOf(anchoredToPrimary, '2026-09-01', 'primary')?.lateShift).toEqual(
      { anchor: 'primary', from: { id: 'm1', name: 'Anna' }, to: { id: 'm2', name: 'Marek' }, eligible: false },
    )
  })

  it('leaves 11–19 out where a correction would not carry it', () => {
    expect(roleSwapOf(pair(), '2026-09-01', 'independent')?.lateShift).toBeNull()
    expect(roleSwapOf(pair(), '2026-09-01', 'primary')?.lateShift).toBeNull()
    expect(roleSwapOf(pair({ days: [day('2026-09-01', 'wt', true)] }), '2026-09-01', 'secondary')?.lateShift).toBeNull()
    expect(roleSwapOf(pair({ days: [] }), '2026-09-01', 'secondary')?.lateShift).toBeNull()
    const noLate = pair({ assignments: pair().assignments.slice(0, 2) })
    expect(roleSwapOf(noLate, '2026-09-01', 'secondary')?.lateShift).toBeNull()
  })

  it('names the roles the other person may not take that day, as the API refuses them', () => {
    const onlyPrimary = [{ role: 'primary' as const, starts_on: '2026-01-01', ends_on: null }]
    const expired = [{ role: 'primary' as const, starts_on: '2026-01-01', ends_on: '2026-08-31' }, { role: 'secondary' as const, starts_on: '2026-01-01', ends_on: null }]
    expect(roleSwapOf(pair({ members: [{ ...members[0], eligibility: onlyPrimary }, members[1]] }), '2026-09-01', 'secondary')?.refused).toEqual({ secondary: 'notEligible' })
    expect(roleSwapOf(pair({ members: [members[0], { ...members[1], eligibility: expired }] }), '2026-09-01', 'secondary')?.refused).toEqual({ primary: 'notEligible' })

    const away = (member_id: string, kind: 'unavailable' | 'prefer_not', starts_on: string, ends_on: string) =>
      ({ member_id, kind, starts_on, ends_on, entry_starts_on: starts_on, entry_ends_on: ends_on, note: null })
    expect(roleSwapOf(pair({ availability: [away('m2', 'unavailable', '2026-08-31', '2026-09-01')] }), '2026-09-01', 'secondary')?.refused)
      .toEqual({ primary: 'unavailable' })
    // Ineligibility is what the API refuses first.
    const both = pair({ members: [{ ...members[0], eligibility: onlyPrimary }, members[1]], availability: [away('m1', 'unavailable', '2026-09-01', '2026-09-01')] })
    expect(roleSwapOf(both, '2026-09-01', 'secondary')?.refused).toEqual({ secondary: 'notEligible' })
    const notThatDay = [away('m1', 'prefer_not', '2026-09-01', '2026-09-01'), away('m1', 'unavailable', '2026-09-02', '2026-09-03'), away('m2', 'unavailable', '2026-08-01', '2026-08-31')]
    expect(roleSwapOf(pair({ availability: notThatDay }), '2026-09-01', 'secondary')?.refused).toEqual({})
  })

  it('needs two team members in two roles', () => {
    expect(roleSwapOf(pair(), '2026-09-02', 'secondary')).toBeNull()
    const same = pair({ assignments: [assignment('2026-09-01', 'primary', 'Anna'), assignment('2026-09-01', 'secondary', 'Anna')] })
    expect(roleSwapOf(same, '2026-09-01', 'secondary')).toBeNull()
    const stranger = pair({ assignments: [assignment('2026-09-01', 'primary', 'Gość'), assignment('2026-09-01', 'secondary', 'Marek')] })
    expect(roleSwapOf(stranger, '2026-09-01', 'secondary')).toBeNull()
  })

  it('sends each role to the other person, 11–19 on the anchor line', () => {
    const swap = roleSwapOf(pair(), '2026-09-01', 'secondary')!
    expect(roleSwapLines(swap, '2026-09-01', true)).toEqual([
      { service_date: '2026-09-01', role: 'primary', replacement_member_id: 'm2', with_late_shift: false },
      { service_date: '2026-09-01', role: 'secondary', replacement_member_id: 'm1', with_late_shift: true },
    ])
    expect(roleSwapLines(swap, '2026-09-01', false).map((line) => line.with_late_shift)).toEqual([false, false])
  })
})

describe('staffingCandidates for several roles (P7)', () => {
  const roster = () => data({
    members: [
      { id: 'm1', display_name: 'Anna' },
      { id: 'm2', display_name: 'Bartek', eligibility: [{ role: 'secondary', starts_on: '2026-01-01', ends_on: null }] },
      { id: 'm3', display_name: 'Celina' },
    ],
    assignments: [
      { ...assignment('2026-09-01', 'primary', 'Anna'), member_id: 'm1' },
      { ...assignment('2026-09-01', 'late_shift', 'Celina'), member_id: 'm3' },
    ],
  })

  it('keeps a person who may take only part of the roles, saying which', () => {
    const byName = Object.fromEntries(staffingCandidates(roster(), '2026-09-01', ['secondary', 'late_shift'])
      .map((item) => [item.display_name, item]))
    expect(byName.Anna.disabledReason).toBe('ma już drugi on-call tego dnia')
    expect(byName.Bartek).toMatchObject({ disabledReason: undefined, partial: { notEligible: ['late_shift'], holds: [] } })
    expect(byName.Celina).toMatchObject({ disabledReason: undefined, partial: { notEligible: [], holds: ['late_shift'] } })
  })

  it('disables a person who may take none of them', () => {
    const [celina] = staffingCandidates(roster(), '2026-09-01', ['late_shift']).filter((item) => item.id === 'm3')
    expect(celina).toMatchObject({ disabledReason: 'już pełni tę rolę tego dnia', partial: undefined })
    const [bartek] = staffingCandidates(roster(), '2026-09-01', ['primary']).filter((item) => item.id === 'm2')
    expect(bartek.disabledReason).toBe('nie ma uprawnień do roli')
  })
})

describe('lateShiftLink', () => {
  const pair = (late: { name: string; id: string | null }, anchor: { name: string; id: string | null }) => data({
    assignments: [
      { ...assignment('2026-09-01', 'secondary', anchor.name), member_id: anchor.id },
      { ...assignment('2026-09-01', 'late_shift', late.name), member_id: late.id },
    ],
  })

  it('says whether the anchor role holder has 11–19 too', () => {
    expect(lateShiftLink(pair({ name: 'Anna', id: 'm1' }, { name: 'Anna', id: 'm1' }), '2026-09-01', 'secondary'))
      .toEqual({ anchor: 'secondary', coupled: true, holder: 'Anna', anchorHolder: 'Anna' })
    expect(lateShiftLink(pair({ name: 'Anna', id: 'm1' }, { name: 'Bartek', id: 'm2' }), '2026-09-01', 'secondary'))
      .toMatchObject({ coupled: false })
  })

  it('reads the name on rows without an identity', () => {
    expect(lateShiftLink(pair({ name: 'Anna', id: null }, { name: 'Anna', id: null }), '2026-09-01', 'secondary'))
      .toMatchObject({ coupled: true })
    expect(lateShiftLink(pair({ name: 'Anna', id: null }, { name: 'Bartek', id: null }), '2026-09-01', 'secondary'))
      .toMatchObject({ coupled: false })
  })

  it('links nothing without a coupling, on a day off or while a slot is empty', () => {
    const coupled = pair({ name: 'Anna', id: 'm1' }, { name: 'Anna', id: 'm1' })
    expect(lateShiftLink(coupled, '2026-09-01', 'independent')).toBeNull()
    expect(lateShiftLink(coupled, '2026-09-01', 'primary')).toBeNull()
    expect(lateShiftLink(coupled, '2026-09-05', 'secondary')).toBeNull()
    expect(lateShiftLink({ ...coupled, days: coupled.days.map((item) => ({ ...item, is_day_off: true })) }, '2026-09-01', 'secondary')).toBeNull()
  })
})

describe('staffChanges', () => {
  it('names who has each role now and whom Undo gives it back to', () => {
    const calendar = data({
      members: [
        { id: 'm1', display_name: 'Anna' },
        { id: 'm2', display_name: 'Bartek', eligibility: [{ role: 'primary', starts_on: '2026-01-01', ends_on: null }] },
        { id: 'm3', display_name: 'Celina' },
      ],
      assignments: [
        { ...assignment('2026-09-01', 'primary', 'Anna'), member_id: 'm1' },
        { ...assignment('2026-09-01', 'secondary', 'Bartek'), member_id: 'm2' },
        { ...assignment('2026-09-01', 'late_shift', 'Celina'), member_id: 'm3' },
      ],
      availability: [{ member_id: 'm3', kind: 'unavailable', starts_on: '2026-09-01', ends_on: '2026-09-01', entry_starts_on: '2026-09-01', entry_ends_on: '2026-09-01', note: null }],
    })
    expect(staffChanges(calendar, '2026-09-01', ['primary', 'secondary', 'late_shift'])).toEqual([
      { role: 'primary', from: 'Anna', restoreTo: 'm1' },
      // Not eligible for SECONDARY any more, or unavailable that day: nothing to give back to.
      { role: 'secondary', from: 'Bartek', restoreTo: null },
      { role: 'late_shift', from: 'Celina', restoreTo: null },
    ])
    expect(staffChanges(calendar, '2026-09-02', ['primary'])).toEqual([{ role: 'primary', from: null, restoreTo: null }])
  })
})

describe('staffingRuns', () => {
  const pair = (service_date: string, available = 2) => ({ service_date, roles: ['primary' as const, 'secondary' as const], available, needed: 2 })
  const shift = (service_date: string) => ({ service_date, roles: ['late_shift' as const], available: 1, needed: 1 })

  it('joins days in a row that say the same about the same roles', () => {
    const runs = staffingRuns([pair('2026-12-10'), shift('2026-12-10'), pair('2026-12-11'), pair('2026-12-12', 1), pair('2026-12-14')])

    expect(runs.map((run) => [run.service_date, run.ends_on, run.roles.join('+'), run.available])).toEqual([
      ['2026-12-10', '2026-12-11', 'primary+secondary', 2],
      ['2026-12-10', '2026-12-10', 'late_shift', 1],
      // One person fewer is another fact; a day's break ends a run.
      ['2026-12-12', '2026-12-12', 'primary+secondary', 1],
      ['2026-12-14', '2026-12-14', 'primary+secondary', 2],
    ])
  })

  it('parts a run where the days differ in what the caller reads beside the count', () => {
    const rows = [{ ...pair('2026-12-10'), scheduled: true }, { ...pair('2026-12-11'), scheduled: false }, { ...pair('2026-12-12'), scheduled: false }]

    expect(staffingRuns(rows, (row) => String(row.scheduled)).map((run) => [run.service_date, run.ends_on, run.scheduled])).toEqual([
      ['2026-12-10', '2026-12-10', true],
      ['2026-12-11', '2026-12-12', false],
    ])
  })
})
