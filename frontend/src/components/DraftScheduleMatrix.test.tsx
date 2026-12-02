import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { renderScreen } from '../test/render'
import { DraftFocus, DraftScheduleMatrix } from './DraftScheduleMatrix'
import { ApiError, AssignmentRole, CalendarData, DraftFairnessImpact, DraftSchedule, FairnessCategory, FairnessMember, api } from '../api'

const category = (deviation: number): FairnessCategory => ({ actual: 20 + deviation, expected: 20, deviation })

const balance = (id: string, name: string, primary: number): FairnessMember => ({
  member_id: id,
  display_name: name,
  active_from: '2025-01-01',
  eligible_days: {},
  primary: category(primary),
  secondary: category(0),
  late_shift: category(0),
  weekends: category(0),
  holidays: category(0),
  total_points: 20 + primary,
})

const draft: DraftSchedule = {
  id: 'd1',
  name: 'Szkic',
  starts_on: '2026-09-21',
  ends_on: '2026-09-21',
  status: 'draft',
  version: 1,
  rotation_mode: 'daily',
  solver_status: 'OPTIMAL',
  acceptance_floor: null,
  assignments: [
    { service_date: '2026-09-21', role: 'primary', assignee_name: 'Anna Kowalska', is_override: false },
    // Held by somebody outside the matrix rows, so the day has no gap.
    { service_date: '2026-09-21', role: 'secondary', assignee_name: 'Ola Zielińska', is_override: false },
  ],
}

const calendar: CalendarData = {
  starts_on: '2026-09-21',
  ends_on: '2026-09-21',
  days: [{ service_date: '2026-09-21', weekday: 'pon', is_day_off: false, holiday_name: null, published: false, events: [] }],
  members: [
    { id: 'm1', display_name: 'Anna Kowalska' },
    { id: 'm2', display_name: 'Marek Nowak' },
  ],
  team_has_members: true,
  assignments: [],
  availability: [],
}

const impact: DraftFairnessImpact = {
  schedule_id: 'd1',
  schedule_version: 1,
  baseline_as_of: '2026-09-20',
  projected_as_of: '2026-09-21',
  baseline_members: [],
  projected_members: [balance('m1', 'Anna Kowalska', -0.5), balance('m2', 'Marek Nowak', 14.01)],
  late_shift_balanced: false,
  criterion_points: 3,
  criterion_met: true,
  spreads: [],
  acceptance_floor: null,
}

beforeEach(() => {
  vi.spyOn(api, 'swapPolicy').mockResolvedValue({ coordinator_approval_required: true, late_shift_anchor: 'secondary' })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('DraftScheduleMatrix correction', () => {
  it('writes the balance change with a decimal comma and names the day as every screen does', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Marek Nowak, pon 21-09-2026, brak dyżuru' }))

    const box = await screen.findByText('Bilans PRIMARY: Marek Nowak')
    expect(box.closest('.box')).toHaveTextContent('+14,01 → +15,01 (+1 punkt)')
  })

  it('waits for the swap policy before offering the roles, and says when it cannot be read', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    let refuse: (error: Error) => void = () => {}
    vi.spyOn(api, 'swapPolicy').mockReturnValueOnce(new Promise((_, reject) => { refuse = reject }))
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Marek Nowak, pon 21-09-2026, brak dyżuru' }))
    const panel = await screen.findByRole('dialog')
    // The 11–19 choices follow the policy, so nothing is offered before it answers.
    expect(within(panel).getByRole('status', { name: 'Wczytywanie…' })).toBeInTheDocument()
    expect(within(panel).queryByRole('group', { name: 'Role do zmiany' })).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: /^Przypisz w szkicu/ })).not.toBeInTheDocument()
    refuse(new ApiError('Polityka niedostępna', 503))
    expect(await within(panel).findByText('Polityka niedostępna')).toBeInTheDocument()
    expect(within(panel).queryByRole('group', { name: 'Role do zmiany' })).not.toBeInTheDocument()
  })
})

type Day = CalendarData['days'][number]

/** Every day from `from` to `to`, Saturdays and Sundays off. */
const range = (from: string, to: string, over: Record<string, Partial<Day>> = {}): Day[] => {
  const days: Day[] = []
  for (let date = new Date(`${from}T12:00:00Z`); date <= new Date(`${to}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + 1)) {
    const service_date = date.toISOString().slice(0, 10)
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6
    days.push({ service_date, weekday: '', is_day_off: weekend, holiday_name: null, published: false, events: [], ...over[service_date] })
  }
  return days
}

describe('DraftScheduleMatrix grid', () => {
  it('shows progress, then a failed load that can be retried', async () => {
    const load = vi.spyOn(api, 'calendar').mockRejectedValue(new ApiError('Serwer niedostępny', 503))
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    expect(screen.getByRole('status', { name: 'Wczytywanie macierzy szkicu…' })).toBeInTheDocument()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Serwer niedostępny')
    load.mockResolvedValue(calendar)
    fireEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }))
    expect(await screen.findByRole('region', { name: 'Macierz szkicu' })).toBeInTheDocument()
  })

  it('heads a long range with month names sized to their columns and marks days off, weeks, today and clashes', async () => {
    // 28-09 to 31-10: three days of September, the whole of October.
    const days = range('2026-09-28', '2026-10-31', {
      '2026-10-10': { holiday_name: 'Święto testowe' },
      '2026-10-12': { events: [{ id: 'e1', title: 'Migracja', color: 'blue' }] },
    })
    vi.spyOn(api, 'calendar').mockResolvedValue({
      ...calendar,
      starts_on: '2026-09-28',
      ends_on: '2026-10-31',
      days,
      availability: [{ member_id: 'm2', kind: 'prefer_not', starts_on: '2026-10-01', ends_on: '2026-10-01', entry_starts_on: '2026-10-01', entry_ends_on: '2026-10-01', entry_working_days: 1, note: null }],
    })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    renderScreen(
      <DraftScheduleMatrix
        result={{
          ...draft,
          starts_on: '2026-09-28',
          ends_on: '2026-10-31',
          assignments: [
            { service_date: '2026-10-01', role: 'primary', assignee_name: 'Anna Kowalska', is_override: true },
            { service_date: '2026-10-01', role: 'late_shift', assignee_name: 'Anna Kowalska', is_override: false },
          ],
          unavailability_conflicts: [{ service_date: '2026-10-01', role: 'primary', assignee_name: 'Anna Kowalska' }],
        }}
        onChange={() => {}}
      />,
    )
    const region = await screen.findByRole('region', { name: 'Macierz szkicu' })
    expect(region.querySelector('table')).toHaveAttribute('data-zoom', '8')
    expect(within(region).getByRole('columnheader', { name: 'wrz 2026' })).toHaveAttribute('colspan', '3')
    expect(within(region).getByRole('columnheader', { name: 'październik 2026' })).toHaveAttribute('colspan', '31')
    const headers = within(region).getAllByRole('columnheader')
    // No day of this draft has a SECONDARY: every day is marked as a gap.
    expect(headers.find((cell) => cell.getAttribute('title') === 'Święto testowe · luka w obsadzie')).toHaveClass('we', 'gap')
    expect(headers.find((cell) => cell.getAttribute('title') === 'Migracja · luka w obsadzie')).toHaveClass('wk', 'gap')
    expect(within(region).getByRole('columnheader', { name: 'sob · 10 · Święto testowe · luka w obsadzie' })).toBeInTheDocument()
    expect(within(region).getByRole('columnheader', { name: 'pon · 12 · Migracja · luka w obsadzie' })).toBeInTheDocument()

    const eventCell = within(region).getByRole('button', { name: 'Anna Kowalska, pon 12-10-2026, wydarzenia: Migracja, brak dyżuru' })
    expect(eventCell).toHaveClass('cell-ev')
    expect(eventCell.style.getPropertyValue('--ev')).toBe('var(--ev-blue)')
    fireEvent.click(eventCell)
    const eventPanel = await screen.findByRole('dialog', { name: 'Wstaw: Anna Kowalska · 12-10-2026' })
    expect(within(eventPanel).getByText('Wydarzenia')).toBeInTheDocument()
    expect(within(eventPanel).getByText('Migracja')).toBeInTheDocument()
    expect(within(eventPanel).queryByRole('button', { name: /Usuń/ })).not.toBeInTheDocument()
    fireEvent.click(within(eventPanel).getByRole('button', { name: 'Zamknij panel' }))

    const clash = within(region).getByRole('button', { name: 'Anna Kowalska, czw 01-10-2026, P 11–19 (PRIMARY korekta kolizja z niedostępnością, 11–19 kolizja z niedostępnością)' })
    expect(clash.closest('td')).toHaveClass('gap')
    expect(within(region).getByRole('button', { name: 'Marek Nowak, czw 01-10-2026, brak dyżuru, Wolę nie' })).toBeInTheDocument()
  })

  it('sizes a two-week range and names a short month by its abbreviation', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({ ...calendar, days: range('2026-09-10', '2026-09-25') })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    const region = await screen.findByRole('region', { name: 'Macierz szkicu' })
    expect(region.querySelector('table')).toHaveAttribute('data-zoom', '4')
    // Today is 10-09-2026.
    expect(within(region).getAllByRole('columnheader').find((cell) => cell.textContent === 'czw10')).toHaveClass('td')
  })

  it('is one tab stop the arrow keys move through, as the published grid', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({ ...calendar, days: range('2026-09-21', '2026-09-22') })
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    const region = await screen.findByRole('region', { name: 'Macierz szkicu' })
    expect(region.querySelector('caption')).toHaveTextContent('Strzałkami przechodzisz po siatce, PageUp i PageDown przeskakują o tydzień.')
    const cells = within(region).getAllByRole('button')
    expect(cells.map((cell) => cell.tabIndex)).toEqual([0, -1, -1, -1])
    cells[0].focus()
    fireEvent.keyDown(cells[0], { key: 'ArrowRight' })
    expect(cells[1]).toHaveFocus()
    fireEvent.keyDown(cells[1], { key: 'ArrowDown' })
    expect(cells[3]).toHaveFocus()
    expect(cells.map((cell) => cell.tabIndex)).toEqual([-1, -1, -1, 0])
  })

  it('keeps a proposed draft read-only', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    renderScreen(<DraftScheduleMatrix result={{ ...draft, status: 'proposed' }} onChange={() => {}} />)
    expect(await screen.findByRole('button', { name: 'Anna Kowalska, pon 21-09-2026, PRIMARY' })).toBeDisabled()
  })
  it('looks every cell up instead of searching the draft for it', async () => {
    const days = range('2026-09-07', '2026-11-01')
    const people = Array.from({ length: 12 }, (_, index) => ({ id: `p${index}`, display_name: `Osoba ${index}` }))
    const availability = people.map((person, index) => ({ member_id: person.id, kind: 'prefer_not' as const, starts_on: days[index].service_date, ends_on: days[index + 3].service_date, entry_starts_on: days[index].service_date, entry_ends_on: days[index + 3].service_date, entry_working_days: 1, note: null }))
    const assignments = days.flatMap(({ service_date }, index) => [
      { service_date, role: 'primary' as const, assignee_name: people[index % 12].display_name, is_override: false },
      { service_date, role: 'secondary' as const, assignee_name: people[(index + 1) % 12].display_name, is_override: false },
    ])
    // Count the searches of the payload's own lists, wherever they come from.
    let searches = 0
    for (const list of [assignments, availability] as unknown[][]) {
      for (const method of ['filter', 'find'] as const) {
        Object.defineProperty(list, method, {
          value: (...args: Parameters<unknown[]['filter']>) => {
            searches += 1
            return (Array.prototype[method] as (...rest: unknown[]) => unknown).apply(list, args)
          },
        })
      }
    }
    vi.spyOn(api, 'calendar').mockResolvedValue({ ...calendar, starts_on: '2026-09-07', ends_on: '2026-11-01', days, members: people, availability })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    renderScreen(<DraftScheduleMatrix result={{ ...draft, starts_on: '2026-09-07', ends_on: '2026-11-01', assignments }} onChange={() => {}} />)
    expect(await screen.findAllByRole('button', { name: /^Osoba 0, / })).toHaveLength(56)
    expect(screen.getByRole('button', { name: 'Osoba 0, pon 07-09-2026, PRIMARY, Wolę nie' })).toBeInTheDocument()

    // Not one search per cell (672 of them).
    expect(searches).toBe(0)
  })
})

describe('DraftScheduleMatrix inspector', () => {
  const weekend: CalendarData = {
    ...calendar,
    starts_on: '2026-09-26',
    ends_on: '2026-09-27',
    days: range('2026-09-26', '2026-09-27', { '2026-09-27': { holiday_name: 'Święto testowe' } }),
    availability: [
      { member_id: 'm2', kind: 'unavailable', starts_on: '2026-09-26', ends_on: '2026-09-26', entry_starts_on: '2026-09-26', entry_ends_on: '2026-09-26', entry_working_days: 1, note: 'wyjazd' },
      { member_id: 'm2', kind: 'prefer', starts_on: '2026-09-27', ends_on: '2026-09-27', entry_starts_on: '2026-09-27', entry_ends_on: '2026-09-27', entry_working_days: 1, note: null },
    ],
  }
  const weekendDraft: DraftSchedule = {
    ...draft,
    starts_on: '2026-09-26',
    ends_on: '2026-09-27',
    assignments: [
      { service_date: '2026-09-26', role: 'primary', assignee_name: 'Anna Kowalska', is_override: false },
      { service_date: '2026-09-27', role: 'secondary', assignee_name: 'Anna Kowalska', is_override: false },
    ],
  }

  it('warns that an unavailable person will be refused and offers no day shift on a day off', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(weekend)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    const save = vi.spyOn(api, 'overrideDraft')
    renderScreen(<DraftScheduleMatrix result={weekendDraft} onChange={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: /^Marek Nowak, sob 26-09-2026/ }))
    const panel = await screen.findByRole('dialog', { name: 'Wstaw: Marek Nowak · 26-09-2026' })
    expect(within(panel).getByText('2X · dzień wolny')).toBeInTheDocument()
    expect(within(panel).getByText('Dzień wolny / 2X - zmiana 11–19 nie występuje.')).toBeInTheDocument()
    const warning = within(panel).getByText('Marek Nowak: Nie mogę').closest('.box')
    expect(warning).toHaveTextContent('Przydział zostanie odrzucony. „wyjazd”')
    const group = within(panel).getByRole('group', { name: 'Role do zmiany' })
    expect(within(group).getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)).toEqual(['PRIMARY', 'SECONDARY'])
    // Nobody holds SECONDARY that day, but Marek cannot take it: nothing
    // promises him the duty, and the box above already says why.
    expect(within(group).getByRole('checkbox', { name: 'SECONDARY' })).toBeChecked()
    expect(within(panel).queryByText(/Nikt nie ma tej roli tego dnia/)).not.toBeInTheDocument()
    expect(within(group).queryByRole('alert')).not.toBeInTheDocument()
    // Blocked, the save stays in reach and does nothing.
    const assign = within(panel).getByRole('button', { name: 'Przypisz w szkicu' })
    expect(assign).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(assign)
    expect(save).not.toHaveBeenCalled()
    // One on-call role of the day is empty: there is no pair to swap.
    expect(within(panel).queryByRole('button', { name: /Zamień miejscami/ })).not.toBeInTheDocument()
  })

  it('draws a leave as a band and refuses a duty on it like "nie mogę"', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({ ...weekend, availability: [{ member_id: 'm2', kind: 'leave', starts_on: '2026-09-26', ends_on: '2026-09-26', entry_starts_on: '2026-09-26', entry_ends_on: '2026-09-26', entry_working_days: 1, note: null }] })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    renderScreen(<DraftScheduleMatrix result={weekendDraft} onChange={() => {}} />)

    const saturday = await screen.findByRole('button', { name: /^Marek Nowak, sob 26-09-2026/ })
    expect(saturday.closest('td')).toHaveClass('lv')
    expect((await screen.findByRole('button', { name: /^Marek Nowak, niedz 27-09-2026/ })).closest('td')).not.toHaveClass('lv')
    fireEvent.click(saturday)
    const panel = await screen.findByRole('dialog', { name: 'Wstaw: Marek Nowak · 26-09-2026' })
    expect(within(panel).getByText('Marek Nowak: Urlop').closest('.box')).toHaveTextContent('Przydział zostanie odrzucony.')
    expect(within(panel).getByRole('button', { name: 'Przypisz w szkicu' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('opens on the role a person holds, prices a day off at two points and names the holiday', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(weekend)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue({
      ...impact,
      projected_members: [balance('m1', 'Anna Kowalska', 0), { ...balance('m2', 'Marek Nowak', 0), secondary: category(-1) }],
    })
    renderScreen(<DraftScheduleMatrix result={weekendDraft} onChange={() => {}} />)

    // Anna holds SECONDARY on Sunday: the inspector opens on it.
    fireEvent.click(await screen.findByRole('button', { name: /^Anna Kowalska, niedz 27-09-2026/ }))
    let panel = await screen.findByRole('dialog', { name: 'Wstaw: Anna Kowalska · 27-09-2026' })
    expect(within(panel).getByText('2X · Święto testowe')).toBeInTheDocument()
    expect(within(panel).getByRole('checkbox', { name: 'SECONDARY' })).toBeChecked()
    // The person already holds the role: nothing to move, and the panel says why.
    expect(within(panel).getByRole('alert')).toHaveTextContent('Anna Kowalska ma już te role tego dnia. Kliknij komórkę osoby, która ma je przejąć, albo zamień ich miejscami.')
    expect(within(panel).getByRole('button', { name: 'Przypisz w szkicu' })).toHaveAttribute('aria-disabled', 'true')

    fireEvent.click(screen.getByRole('button', { name: /^Marek Nowak, niedz 27-09-2026/ }))
    panel = await screen.findByRole('dialog', { name: 'Wstaw: Marek Nowak · 27-09-2026' })
    // Marek has no duty that day: the inspector starts on PRIMARY, which nobody holds.
    expect(within(panel).getByRole('checkbox', { name: 'PRIMARY' })).toBeChecked()
    // The empty role can be filled: nobody now, Marek after the correction.
    expect(panel.querySelector('.swap-preview')).toHaveTextContent('brak obsady → Marek Nowak')
    expect(within(panel).getByText('Nikt nie ma tej roli tego dnia. Marek Nowak dostanie dyżur, nikt go nie straci.')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Przypisz w szkicu' })).toBeEnabled()
    expect(within(panel).getByText('Marek Nowak: Chętnie wezmę').closest('.box')).toHaveTextContent(/^Marek Nowak: Chętnie wezmę$/)

    // PRIMARY and SECONDARY exclude each other: one is let go first.
    expect(within(panel).getByRole('checkbox', { name: 'SECONDARY' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(panel).getByText('SECONDARY niedostępna: jedna osoba nie może mieć obu on-call tego dnia.')).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'PRIMARY' }))
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'SECONDARY' }))
    expect(panel).toHaveAccessibleName('Wstaw: Marek Nowak · 27-09-2026')
    expect(panel.querySelector('.swap-preview')).toHaveTextContent('Anna Kowalska → Marek Nowak')
    expect(within(panel).getByText('Bilans SECONDARY: Marek Nowak').closest('.box')).toHaveTextContent('−1 → +1 (+2 punkty za dzień 2X)')
  })

  it('prices a day shift at one point even on a working day', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    renderScreen(<DraftScheduleMatrix result={{ ...draft, assignments: [...draft.assignments, { service_date: '2026-09-21', role: 'late_shift', assignee_name: 'Anna Kowalska', is_override: false }] }} onChange={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ }))
    const panel = await screen.findByRole('dialog', { name: 'Wstaw: Marek Nowak · 21-09-2026' })
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'PRIMARY' }))
    fireEvent.click(within(panel).getByRole('checkbox', { name: /^11–19/ }))
    expect(within(panel).getByText('Bilans 11–19: Marek Nowak').closest('.box')).toHaveTextContent('0 → +1 (+1 punkt)')
  })

  it('saves the correction, hands the new draft over and closes', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    let finish: (value: DraftSchedule) => void = () => {}
    const save = vi.spyOn(api, 'overrideDraft').mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    const onChange = vi.fn()
    renderScreen(<DraftScheduleMatrix result={draft} onChange={onChange} />)

    fireEvent.click(await screen.findByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ }))
    const panel = await screen.findByRole('dialog', { name: 'Wstaw: Marek Nowak · 21-09-2026' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Przypisz w szkicu' }))
    expect(await within(panel).findByRole('button', { name: /Zapisuję/ })).toBeDisabled()
    expect(save.mock.calls[0][0]).toEqual({ id: 'd1', expected_version: 1, service_date: '2026-09-21', assignments: [{ role: 'primary', replacement_member_id: 'm2' }] })

    const next = { ...draft, version: 2, assignments: [{ ...draft.assignments[0], assignee_name: 'Marek Nowak', is_override: true }, draft.assignments[1]] }
    finish(next)
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(next))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Marek Nowak · 21-09-2026$/ })).not.toBeInTheDocument())
    expect(await screen.findByText('Przypisano w szkicu 21 wrz · PRIMARY: Anna Kowalska → Marek Nowak')).toBeInTheDocument()
    expect(screen.getByText('nic nie blokuje szkicu')).toBeInTheDocument()

    // Undo is the same correction back to the person it replaced, on the new version.
    const restored = { ...draft, version: 3 }
    save.mockResolvedValue(restored)
    fireEvent.click(screen.getByRole('button', { name: 'Cofnij' }))
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(restored))
    expect(save.mock.calls[1][0]).toEqual({ id: 'd1', expected_version: 2, service_date: '2026-09-21', assignments: [{ role: 'primary', replacement_member_id: 'm1' }] })
  })

  it('fills a role the solver left empty, from a day marked as a gap', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    const onlyPrimary = { ...draft, assignments: [draft.assignments[0]] }
    const next = { ...draft, version: 2, assignments: [draft.assignments[0], { ...draft.assignments[1], assignee_name: 'Marek Nowak', is_override: true }] }
    const save = vi.spyOn(api, 'overrideDraft').mockResolvedValue(next)
    const onChange = vi.fn()
    renderScreen(<DraftScheduleMatrix result={onlyPrimary} onChange={onChange} />)

    const region = await screen.findByRole('region', { name: 'Macierz szkicu' })
    expect(within(region).getByRole('columnheader', { name: 'pon · 21 · luka w obsadzie' })).toHaveClass('gap')
    fireEvent.click(within(region).getByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ }))
    const panel = await screen.findByRole('dialog', { name: 'Wstaw: Marek Nowak · 21-09-2026' })
    // An empty cell on a gap day opens on the empty role.
    expect(within(panel).getByRole('checkbox', { name: 'SECONDARY' })).toBeChecked()
    expect(panel.querySelector('.swap-preview')).toHaveTextContent('brak obsady → Marek Nowak')
    fireEvent.click(within(panel).getByRole('button', { name: 'Przypisz w szkicu' }))

    expect(await screen.findByText('Przypisano w szkicu 21 wrz · SECONDARY: brak → Marek Nowak')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith({ id: 'd1', expected_version: 1, service_date: '2026-09-21', assignments: [{ role: 'secondary', replacement_member_id: 'm2' }] })
    expect(onChange).toHaveBeenCalledWith(next)
    // Nobody to give the role back to: the API has no empty slot to restore.
    expect(screen.queryByRole('button', { name: 'Cofnij' })).not.toBeInTheDocument()
  })

  it('counts the problems still blocking the corrected draft, as the "Popraw" button does', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    vi.spyOn(api, 'overrideDraft').mockResolvedValue({
      ...draft,
      version: 2,
      unavailability_conflicts: [
        { service_date: '2026-09-21', role: 'primary', assignee_name: 'Marek Nowak' },
        { service_date: '2026-09-21', role: 'primary', assignee_name: 'Anna Kowalska' },
      ],
      // Advice, not a blocker: it is not among the problems left to fix.
      stale_changes_count: 1,
    })
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Przypisz w szkicu' }))

    expect(await screen.findByText('zostało: 2 problemy')).toBeInTheDocument()
  })

  it('says nothing blocks the corrected draft while advice is still listed, not that the draft has no problems', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    vi.spyOn(api, 'overrideDraft').mockResolvedValue({ ...draft, version: 2, stale_changes_count: 1 })
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Przypisz w szkicu' }))

    expect(await screen.findByText('nic nie blokuje szkicu')).toBeInTheDocument()
    expect(screen.queryByText(/brak problemów/)).not.toBeInTheDocument()
  })

  it('corrects away from somebody no longer in the range, without Undo', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    const next = { ...draft, version: 2, assignments: [{ ...draft.assignments[0], assignee_name: 'Marek Nowak', is_override: true }, draft.assignments[1]] }
    const save = vi.spyOn(api, 'overrideDraft').mockResolvedValue(next)
    const onChange = vi.fn()
    renderScreen(<DraftScheduleMatrix result={{ ...draft, assignments: [{ ...draft.assignments[0], assignee_name: 'Osoba usunięta #7' }, draft.assignments[1]] }} onChange={onChange} />)

    fireEvent.click(await screen.findByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Przypisz w szkicu' }))

    expect(await screen.findByText('Przypisano w szkicu 21 wrz · PRIMARY: Osoba usunięta #7 → Marek Nowak')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith({ id: 'd1', expected_version: 1, service_date: '2026-09-21', assignments: [{ role: 'primary', replacement_member_id: 'm2' }] })
    expect(onChange).toHaveBeenCalledWith(next)
    expect(screen.queryByRole('button', { name: 'Cofnij' })).not.toBeInTheDocument()
  })

  it('hands the slot back by id when two people share the replaced name', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({ ...calendar, members: [...calendar.members, { id: 'm3', display_name: 'Anna Kowalska' }] })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    const held = { ...draft, assignments: [{ ...draft.assignments[0], member_id: 'm3' }, draft.assignments[1]] }
    const save = vi.spyOn(api, 'overrideDraft').mockResolvedValue({ ...draft, version: 2, assignments: [{ ...draft.assignments[0], assignee_name: 'Marek Nowak', member_id: 'm2', is_override: true }, draft.assignments[1]] })
    renderScreen(<DraftScheduleMatrix result={held} onChange={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Przypisz w szkicu' }))

    expect(await screen.findByText('Przypisano w szkicu 21 wrz · PRIMARY: Anna Kowalska → Marek Nowak')).toBeInTheDocument()
    save.mockResolvedValue({ ...held, version: 3 })
    fireEvent.click(screen.getByRole('button', { name: 'Cofnij' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(save.mock.calls[1][0]).toEqual({ id: 'd1', expected_version: 2, service_date: '2026-09-21', assignments: [{ role: 'primary', replacement_member_id: 'm3' }] })
  })

  it('offers no Undo when the person replaced is unavailable that day', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({ ...calendar, availability: [{ member_id: 'm1', kind: 'unavailable', starts_on: '2026-09-21', ends_on: '2026-09-21', entry_starts_on: '2026-09-21', entry_ends_on: '2026-09-21', entry_working_days: 1, note: null }] })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    const save = vi.spyOn(api, 'overrideDraft').mockResolvedValue({ ...draft, version: 2, assignments: [{ ...draft.assignments[0], assignee_name: 'Marek Nowak', is_override: true }, draft.assignments[1]] })
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Przypisz w szkicu' }))

    expect(await screen.findByText('Przypisano w szkicu 21 wrz · PRIMARY: Anna Kowalska → Marek Nowak')).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Cofnij' })).not.toBeInTheDocument()
  })

  it('shows a refused correction and closes on cancel or the close button', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    vi.spyOn(api, 'overrideDraft').mockRejectedValue(new ApiError('Szkic zmienił wersję', 409))
    renderScreen(<DraftScheduleMatrix result={draft} onChange={() => {}} />)

    const cell = await screen.findByRole('button', { name: /^Marek Nowak, pon 21-09-2026/ })
    fireEvent.click(cell)
    let panel = await screen.findByRole('dialog', { name: 'Wstaw: Marek Nowak · 21-09-2026' })
    expect(cell).toHaveClass('cell-sel')
    fireEvent.click(within(panel).getByRole('button', { name: 'Przypisz w szkicu' }))
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Szkic zmienił wersję')

    fireEvent.click(within(panel).getByRole('button', { name: 'Anuluj' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    fireEvent.click(cell)
    panel = await screen.findByRole('dialog', { name: 'Wstaw: Marek Nowak · 21-09-2026' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Zamknij panel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('DraftScheduleMatrix focus from the problems table', () => {
  it('opens the cell once, and ignores a cell outside the matrix', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(impact)
    const focus: DraftFocus = { service_date: '2026-09-21', assignee_name: 'Anna Kowalska', role: 'secondary' }
    function Harness() {
      const [current, setCurrent] = useState<DraftFocus>({ ...focus, assignee_name: 'Nieznany' })
      return (
        <>
          <button type="button" onClick={() => setCurrent(focus)}>Popraw</button>
          <button type="button" onClick={() => setCurrent({ ...focus })}>Popraw znowu</button>
          <DraftScheduleMatrix result={draft} onChange={() => {}} focus={current} />
        </>
      )
    }
    renderScreen(<Harness />)
    await screen.findByRole('region', { name: 'Macierz szkicu' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Popraw' }))
    // Anna keeps PRIMARY that day, so the panel opens on SECONDARY saying why she cannot take it.
    const panel = await screen.findByRole('dialog', { name: 'Wstaw: Anna Kowalska · 21-09-2026' })
    expect(within(panel).getByRole('checkbox', { name: 'SECONDARY' })).toBeChecked()
    expect(within(panel).getByRole('alert')).toHaveTextContent('Anna Kowalska ma już drugi on-call tego dnia.')
    fireEvent.click(within(panel).getByRole('button', { name: 'Anuluj' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // A re-render keeps the consumed focus closed; a new request opens the cell again.
    fireEvent.click(screen.getByRole('button', { name: 'Popraw' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Popraw znowu' }))
    expect(await screen.findByRole('dialog', { name: 'Wstaw: Anna Kowalska · 21-09-2026' })).toBeInTheDocument()
  })
})

describe('DraftScheduleMatrix roles and role swap', () => {
  // Monday 21-09: Anna PRIMARY, Marek SECONDARY and 11–19, as the policy couples them.
  const team: CalendarData = {
    ...calendar,
    members: [...calendar.members, { id: 'm3', display_name: 'Celina Dąbrowska' }],
  }
  const pair: DraftSchedule = {
    ...draft,
    assignments: [
      { service_date: '2026-09-21', role: 'primary', assignee_name: 'Anna Kowalska', is_override: false },
      { service_date: '2026-09-21', role: 'secondary', assignee_name: 'Marek Nowak', is_override: false },
      { service_date: '2026-09-21', role: 'late_shift', assignee_name: 'Marek Nowak', is_override: false },
    ],
  }
  const balances = { ...impact, projected_members: [...impact.projected_members, balance('m3', 'Celina Dąbrowska', 0)] }
  const eligibleFor = (...roles: AssignmentRole[]) => roles.map((role) => ({ role, starts_on: '2026-01-01', ends_on: null }))

  const openCell = async (name: RegExp, title: string) => {
    fireEvent.click(await screen.findByRole('button', { name }))
    return screen.findByRole('dialog', { name: title })
  }

  it('gives SECONDARY and 11–19 to one person in one correction, and Undo hands both back', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(team)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    const next = { ...pair, version: 2 }
    const save = vi.spyOn(api, 'overrideDraft').mockResolvedValue(next)
    const onChange = vi.fn()
    renderScreen(<DraftScheduleMatrix result={pair} onChange={onChange} />)

    const panel = await openCell(/^Celina Dąbrowska, pon 21-09-2026/, 'Wstaw: Celina Dąbrowska · 21-09-2026')
    const group = within(panel).getByRole('group', { name: 'Role do zmiany' })
    expect(within(group).getByRole('checkbox', { name: 'PRIMARY' })).toBeChecked()
    expect(within(group).getByRole('checkbox', { name: '11–19 · razem z SECONDARY' })).not.toBeChecked()
    fireEvent.click(within(group).getByRole('checkbox', { name: 'PRIMARY' }))
    expect(within(group).getByRole('alert')).toHaveTextContent('Wybierz co najmniej jedną rolę.')
    expect(within(panel).getByRole('button', { name: 'Przypisz w szkicu' })).toHaveAttribute('aria-disabled', 'true')

    // SECONDARY brings 11–19 along: Marek holds both, as the policy couples them.
    fireEvent.click(within(group).getByRole('checkbox', { name: 'SECONDARY' }))
    await waitFor(() => expect(within(group).getByRole('checkbox', { name: '11–19 · razem z SECONDARY' })).toBeChecked())
    expect(group).toHaveTextContent('11–19 zaznaczona z polityki, bo Marek Nowak ma ją razem z SECONDARY.')
    const preview = panel.querySelector('.swap-preview')!
    expect(preview).toHaveTextContent('Marek Nowak → Celina Dąbrowska')
    expect(preview).toHaveTextContent('przechodzi razem z SECONDARY')
    expect(within(panel).getByText('Bilans SECONDARY: Celina Dąbrowska')).toBeInTheDocument()
    expect(within(panel).getByText('Bilans 11–19: Celina Dąbrowska')).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Przypisz w szkicu (2 role)' }))

    expect(await screen.findByText('Przypisano w szkicu 21 wrz: Celina Dąbrowska na SECONDARY i 11–19')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith({
      id: 'd1',
      expected_version: 1,
      service_date: '2026-09-21',
      assignments: [{ role: 'secondary', replacement_member_id: 'm3' }, { role: 'late_shift', replacement_member_id: 'm3' }],
    })
    expect(onChange).toHaveBeenCalledWith(next)

    save.mockResolvedValue({ ...pair, version: 3 })
    fireEvent.click(screen.getByRole('button', { name: 'Cofnij' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(save.mock.calls[1][0].assignments).toEqual([
      { role: 'secondary', replacement_member_id: 'm2' },
      { role: 'late_shift', replacement_member_id: 'm2' },
    ])
    expect(save.mock.calls[1][0].expected_version).toBe(2)
  })

  it('opens a cell holding only 11–19 on 11–19 alone', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(team)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    const late = { ...pair, assignments: [...pair.assignments.slice(0, 2), { ...pair.assignments[2], assignee_name: 'Celina Dąbrowska' }] }
    renderScreen(<DraftScheduleMatrix result={late} onChange={() => {}} />)

    const panel = await openCell(/^Celina Dąbrowska, pon 21-09-2026/, 'Wstaw: Celina Dąbrowska · 21-09-2026')
    expect(within(panel).getByRole('checkbox', { name: '11–19 · dziś: Celina Dąbrowska' })).toBeChecked()
    expect(within(panel).getByRole('checkbox', { name: 'PRIMARY' })).not.toBeChecked()
    expect(within(panel).getByRole('button', { name: 'Przypisz w szkicu' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('opens a cell on every role it shows, even when the policy ties 11–19 to the other role', async () => {
    vi.spyOn(api, 'swapPolicy').mockResolvedValue({ coordinator_approval_required: true, late_shift_anchor: 'primary' })
    vi.spyOn(api, 'calendar').mockResolvedValue(team)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    renderScreen(<DraftScheduleMatrix result={pair} onChange={() => {}} />)

    const panel = await openCell(/^Marek Nowak, pon 21-09-2026/, 'Wstaw: Marek Nowak · 21-09-2026')
    await waitFor(() => expect(within(panel).getByRole('checkbox', { name: /^11–19/ })).toBeChecked())
    expect(within(panel).getByRole('checkbox', { name: 'SECONDARY' })).toBeChecked()
    expect(within(panel).getByRole('alert')).toHaveTextContent('Marek Nowak ma już te role tego dnia.')
    expect(within(panel).getByRole('button', { name: 'Przypisz w szkicu (2 role)' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('says under the roles why the person cannot take them, without changing what is ticked', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({
      ...team,
      members: [
        { ...team.members[0], eligibility: eligibleFor('primary', 'secondary', 'late_shift') },
        { ...team.members[1], eligibility: eligibleFor('primary', 'secondary', 'late_shift') },
        { ...team.members[2], eligibility: eligibleFor('primary', 'secondary') },
        { id: 'm4', display_name: 'Jan Wiśniewski', active_until: '2026-09-01' },
      ],
    })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    renderScreen(<DraftScheduleMatrix result={pair} onChange={() => {}} />)

    let panel = await openCell(/^Celina Dąbrowska, pon 21-09-2026/, 'Wstaw: Celina Dąbrowska · 21-09-2026')
    fireEvent.click(within(panel).getByRole('checkbox', { name: /^11–19/ }))
    expect(panel).toHaveAccessibleName('Wstaw: Celina Dąbrowska · 21-09-2026')
    expect(within(panel).getByRole('alert')).toHaveTextContent('Celina Dąbrowska nie ma uprawnień do 11–19. Odznacz 11–19 albo kliknij komórkę innej osoby.')
    expect(within(panel).getByRole('checkbox', { name: /^11–19/ })).toBeChecked()
    expect(within(panel).getByRole('button', { name: 'Przypisz w szkicu (2 role)' })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(within(panel).getByRole('checkbox', { name: /^11–19/ }))
    expect(within(panel).getByRole('button', { name: 'Przypisz w szkicu' })).toBeEnabled()

    // Anna keeps PRIMARY: 11–19 she may take, a second PRIMARY she cannot.
    panel = await openCell(/^Anna Kowalska, pon 21-09-2026/, 'Wstaw: Anna Kowalska · 21-09-2026')
    fireEvent.click(within(panel).getByRole('checkbox', { name: /^11–19/ }))
    expect(within(panel).getByRole('alert')).toHaveTextContent('Anna Kowalska ma już PRIMARY. Odznacz PRIMARY albo kliknij komórkę innej osoby.')

    panel = await openCell(/^Jan Wiśniewski, pon 21-09-2026/, 'Wstaw: Jan Wiśniewski · 21-09-2026')
    expect(within(panel).getByRole('alert')).toHaveTextContent('Jan Wiśniewski nie ma uprawnień do roli.')
  })

  it('swaps by id when two people share the name of a holder, Undo trading back to the same person', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({ ...team, members: [...team.members, { id: 'm4', display_name: 'Anna Kowalska' }] })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    const held = { ...pair, assignments: [{ ...pair.assignments[0], member_id: 'm4' }, ...pair.assignments.slice(1)] }
    const save = vi.spyOn(api, 'overrideDraft').mockResolvedValue({ ...held, version: 2 })
    renderScreen(<DraftScheduleMatrix result={held} onChange={() => {}} />)

    const panel = await openCell(/^Celina Dąbrowska, pon 21-09-2026/, 'Wstaw: Celina Dąbrowska · 21-09-2026')
    fireEvent.click(within(panel).getByRole('button', { name: 'Zamień miejscami: Anna Kowalska na SECONDARY, Marek Nowak na PRIMARY' }))
    fireEvent.click(within(panel).getByRole('button', { name: 'Zamień miejscami' }))

    await screen.findByRole('button', { name: 'Cofnij' })
    expect(save.mock.calls[0][0].assignments).toEqual([
      { role: 'primary', replacement_member_id: 'm2' },
      { role: 'secondary', replacement_member_id: 'm4' },
      { role: 'late_shift', replacement_member_id: 'm4' },
    ])
    save.mockResolvedValue({ ...held, version: 3 })
    fireEvent.click(screen.getByRole('button', { name: 'Cofnij' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(save.mock.calls[1][0].assignments).toEqual([
      { role: 'primary', replacement_member_id: 'm4' },
      { role: 'secondary', replacement_member_id: 'm2' },
      { role: 'late_shift', replacement_member_id: 'm2' },
    ])
  })

  it('swaps the day’s on-call pair with 11–19 in one draft correction, Undo trading back', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(team)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    const swapped = { ...pair, version: 2 }
    const save = vi.spyOn(api, 'overrideDraft').mockResolvedValue(swapped)
    const onChange = vi.fn()
    renderScreen(<DraftScheduleMatrix result={pair} onChange={onChange} />)

    const panel = await openCell(/^Celina Dąbrowska, pon 21-09-2026/, 'Wstaw: Celina Dąbrowska · 21-09-2026')
    const trigger = within(panel).getByRole('button', { name: 'Zamień miejscami: Anna Kowalska na SECONDARY, Marek Nowak na PRIMARY' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const frame = within(panel).getByRole('region', { name: 'Zamiana miejscami' })
    expect(trigger).toHaveAttribute('aria-controls', frame.id)
    expect(panel).toHaveAccessibleName('Celina Dąbrowska · 21-09-2026')
    expect(within(panel).queryByRole('group', { name: 'Role do zmiany' })).not.toBeInTheDocument()
    expect(frame).toHaveTextContent('Anna Kowalska → Marek Nowak')
    expect(frame).toHaveTextContent('Marek Nowak → Anna Kowalska')
    const carry = within(frame).getByRole('checkbox', { name: 'razem z SECONDARY' })
    expect(carry).toBeChecked()
    expect(carry).toHaveAccessibleDescription('Odznaczenie zostawia 11–19 bez zmian.')
    // A draft keeps no rules to check here: its problems are in the table.
    expect(frame.querySelector('.rule-line')).toBeNull()
    fireEvent.click(within(panel).getByRole('button', { name: 'Zamień miejscami' }))

    expect(await screen.findByText('Zamieniono miejscami 21 wrz: Marek Nowak PRIMARY, Anna Kowalska SECONDARY i 11–19')).toBeInTheDocument()
    expect(screen.getByText('nic nie blokuje szkicu')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith({
      id: 'd1',
      expected_version: 1,
      service_date: '2026-09-21',
      assignments: [
        { role: 'primary', replacement_member_id: 'm2' },
        { role: 'secondary', replacement_member_id: 'm1' },
        { role: 'late_shift', replacement_member_id: 'm1' },
      ],
    })
    expect(onChange).toHaveBeenCalledWith(swapped)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /21-09-2026$/ })).not.toBeInTheDocument())

    const restored = { ...pair, version: 3 }
    save.mockResolvedValue(restored)
    fireEvent.click(screen.getByRole('button', { name: 'Cofnij' }))
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(restored))
    expect(save.mock.calls[1][0]).toEqual({
      id: 'd1',
      expected_version: 2,
      service_date: '2026-09-21',
      assignments: [
        { role: 'primary', replacement_member_id: 'm1' },
        { role: 'secondary', replacement_member_id: 'm2' },
        { role: 'late_shift', replacement_member_id: 'm2' },
      ],
    })
  })

  it('leaves 11–19 out when unticked, shows a refused save in the frame and closes it', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(team)
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    const save = vi.spyOn(api, 'overrideDraft').mockRejectedValue(new ApiError('Szkic zmienił wersję', 409))
    renderScreen(<DraftScheduleMatrix result={pair} onChange={() => {}} />)

    const panel = await openCell(/^Anna Kowalska, pon 21-09-2026/, 'Wstaw: Anna Kowalska · 21-09-2026')
    fireEvent.click(within(panel).getByRole('button', { name: /^Zamień miejscami:/ }))
    const frame = within(panel).getByRole('region', { name: 'Zamiana miejscami' })
    fireEvent.click(within(frame).getByRole('checkbox', { name: /razem z SECONDARY/ }))
    expect(frame).toHaveTextContent('Marek Nowak (bez zmian)')
    fireEvent.click(within(panel).getByRole('button', { name: 'Zamień miejscami' }))

    expect(await within(frame).findByRole('alert')).toHaveTextContent('Szkic zmienił wersję')
    expect(save.mock.calls[0][0].assignments).toEqual([
      { role: 'primary', replacement_member_id: 'm2' },
      { role: 'secondary', replacement_member_id: 'm1' },
    ])

    // The trigger closes the frame it opened, Cancel closes it too.
    fireEvent.click(within(panel).getByRole('button', { name: /^Zamień miejscami:/ }))
    expect(within(panel).queryByRole('region', { name: 'Zamiana miejscami' })).not.toBeInTheDocument()
    expect(within(panel).getByRole('group', { name: 'Role do zmiany' })).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: /^Zamień miejscami:/ }))
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Anuluj' }))
    expect(within(panel).queryByRole('region', { name: 'Zamiana miejscami' })).not.toBeInTheDocument()
  })

  it('swaps without Undo when a holder may no longer take their role back', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({
      ...team,
      members: [
        { ...team.members[0], eligibility: eligibleFor('secondary', 'late_shift') },
        { ...team.members[1], eligibility: eligibleFor('primary', 'secondary', 'late_shift') },
        team.members[2],
      ],
    })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    const swapped = { ...pair, version: 2 }
    const save = vi.spyOn(api, 'overrideDraft').mockResolvedValue(swapped)
    const onChange = vi.fn()
    renderScreen(<DraftScheduleMatrix result={pair} onChange={onChange} />)

    const panel = await openCell(/^Celina Dąbrowska, pon 21-09-2026/, 'Wstaw: Celina Dąbrowska · 21-09-2026')
    fireEvent.click(within(panel).getByRole('button', { name: /^Zamień miejscami:/ }))
    fireEvent.click(within(panel).getByRole('button', { name: 'Zamień miejscami' }))

    expect(await screen.findByText('Zamieniono miejscami 21 wrz: Marek Nowak PRIMARY, Anna Kowalska SECONDARY i 11–19')).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(swapped)
    // Anna has lost PRIMARY since the draft was generated: the inverse would be refused.
    expect(screen.queryByRole('button', { name: 'Cofnij' })).not.toBeInTheDocument()
  })

  it('keeps a swap one holder may not take from being opened', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue({
      ...team,
      members: [
        { ...team.members[0], eligibility: eligibleFor('primary', 'secondary') },
        { ...team.members[1], eligibility: eligibleFor('secondary', 'late_shift') },
        team.members[2],
      ],
    })
    vi.spyOn(api, 'draftFairnessImpact').mockResolvedValue(balances)
    const save = vi.spyOn(api, 'overrideDraft')
    renderScreen(<DraftScheduleMatrix result={pair} onChange={() => {}} />)

    const panel = await openCell(/^Marek Nowak, pon 21-09-2026/, 'Wstaw: Marek Nowak · 21-09-2026')
    const refused = within(panel).getByRole('button', { name: /^Zamień miejscami:/ })
    expect(refused).toHaveAttribute('aria-disabled', 'true')
    expect(refused).toHaveAccessibleDescription('Marek Nowak nie ma tego dnia uprawnień do PRIMARY, więc tej zamiany nie da się zrobić.')
    fireEvent.click(refused)
    expect(within(panel).queryByRole('region', { name: 'Zamiana miejscami' })).not.toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })
})
