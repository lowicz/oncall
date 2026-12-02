import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { renderScreen } from '../test/render'
import { CalendarDayList } from './CalendarDayList'
import type { CalendarData } from '../api'

type Day = CalendarData['days'][number]
type Row = CalendarData['assignments'][number]

const day = (service_date: string, over: Partial<Day> = {}): Day => ({
  service_date, weekday: '', is_day_off: false, holiday_name: null, published: true, events: [], ...over,
})

const duty = (service_date: string, role: Row['role'], assignee_name: string, over: Partial<Row> = {}): Row => ({
  service_date, role, assignee_name, is_override: false, schedule_id: 's1', schedule_version: 1, member_id: null, change_kind: null, ...over,
})

// Wednesday 09-09 to Tuesday 15-09-2026; "today" is Thursday 10-09.
const data: CalendarData = {
  starts_on: '2026-09-09',
  ends_on: '2026-09-15',
  days: [
    day('2026-09-09'),
    day('2026-09-10', { events: [{ id: 'e1', title: 'Migracja bazy', color: 'blue' }] }),
    day('2026-09-12', { is_day_off: true }),
    day('2026-09-13', { is_day_off: true, holiday_name: 'Święto testowe' }),
    day('2026-09-14'),
    day('2026-09-15', { published: false }),
  ],
  members: [{ id: 'm1', display_name: 'Anna Kowalska' }, { id: 'm2', display_name: 'Marek Nowak' }],
  team_has_members: true,
  assignments: [
    duty('2026-09-09', 'primary', 'Anna Kowalska'),
    duty('2026-09-09', 'secondary', 'Marek Nowak', { change_kind: 'swap' }),
    duty('2026-09-12', 'primary', 'Marek Nowak'),
    duty('2026-09-13', 'late_shift', 'Anna Kowalska'),
  ],
  availability: [
    { member_id: 'm1', kind: 'unavailable', starts_on: '2026-09-14', ends_on: '2026-09-14', entry_starts_on: '2026-09-14', entry_ends_on: '2026-09-14', entry_working_days: 1, note: null },
    { member_id: 'm2', kind: 'prefer', starts_on: '2026-09-09', ends_on: '2026-09-15', entry_starts_on: '2026-09-09', entry_ends_on: '2026-09-15', entry_working_days: 1, note: null },
  ],
}

const items = () => within(screen.getByRole('list', { name: 'Grafik dzień po dniu' })).getAllByRole('listitem')

describe('CalendarDayList', () => {
  it('reads the schedule a day at a time, under week headings', () => {
    renderScreen(
      <CalendarDayList
        data={data}
        displayName="Anna Kowalska"
        gaps={[{ service_date: '2026-09-10', missing: ['primary', 'secondary'] }, { service_date: '2026-09-15', missing: ['primary'] }]}
        onSelectDay={vi.fn()}
        selectedDate="2026-09-12"
      />,
    )
    expect(screen.getByText('Tydzień 37 · 7 – 13 wrz')).toBeInTheDocument()
    expect(screen.getByText('Tydzień 38 · 14 – 20 wrz')).toBeInTheDocument()

    const [wed, thu, sat, sun, mon, tue] = items()
    expect(within(wed).getByText('Anna Kowalska')).toHaveClass('dayrow-you')
    expect(within(wed).getByText('Marek Nowak')).not.toHaveClass('dayrow-you')
    expect(within(wed).getAllByText('brak obsady')).toHaveLength(1)

    expect(thu).toHaveClass('dayrow-td', 'dayrow-gap')
    expect(within(thu).getByText('brak: PRIMARY, SECONDARY')).toBeInTheDocument()
    expect(within(thu).getByText('Migracja bazy')).toBeInTheDocument()

    // A day off without a day shift offers no late-shift row.
    expect(sat).toHaveClass('dayrow-we', 'dayrow-sel')
    expect(within(sat).getAllByRole('button')).toHaveLength(2)
    expect(within(sat).getByText('2X')).toBeInTheDocument()
    expect(within(sun).getByText('Święto testowe')).toBeInTheDocument()
    expect(within(sun).getAllByRole('button')).toHaveLength(3)

    expect(within(mon).getByText('Twoja dostępność: Nie mogę')).toBeInTheDocument()
    expect(within(tue).getByText('poza publikacją')).toBeInTheDocument()
    expect(tue).not.toHaveClass('dayrow-gap')
    expect(within(tue).queryByText(/brak:/)).not.toBeInTheDocument()
  })

  it('hands the chosen day and role to the caller', () => {
    const onSelectDay = vi.fn()
    renderScreen(<CalendarDayList data={data} displayName="Anna Kowalska" gaps={[]} onSelectDay={onSelectDay} />)
    fireEvent.click(screen.getByRole('button', { name: 'SECONDARY, śr 09-09-2026, Marek Nowak' }))
    expect(onSelectDay).toHaveBeenCalledWith(data.days[0], 'secondary')
  })

  it('shows no availability for a viewer who is not on the team', () => {
    renderScreen(<CalendarDayList data={data} displayName="Gość" gaps={[]} onSelectDay={vi.fn()} />)
    expect(screen.queryByText(/Twoja dostępność/)).not.toBeInTheDocument()
    expect(within(items()[4]).queryByText('Chętnie wezmę')).not.toBeInTheDocument()
  })

  it('names the colleagues on leave on a day and leaves the reader\'s own leave to its mark', () => {
    const onLeave: CalendarData = {
      ...data,
      availability: [
        { member_id: 'm2', kind: 'leave', starts_on: '2026-09-09', ends_on: '2026-09-10', entry_starts_on: '2026-09-09', entry_ends_on: '2026-09-10', entry_working_days: 1, note: null },
        { member_id: 'm1', kind: 'leave', starts_on: '2026-09-12', ends_on: '2026-09-12', entry_starts_on: '2026-09-12', entry_ends_on: '2026-09-12', entry_working_days: 1, note: null },
      ],
    }
    const { unmount } = renderScreen(<CalendarDayList data={onLeave} displayName="Anna Kowalska" gaps={[]} onSelectDay={vi.fn()} />)
    const [wed, thu, sat, sun] = items()
    // A line across the row: a `div` there would be laid out as a role row, in its 34 px mark column.
    expect(within(wed).getByText('Na urlopie: Marek Nowak').matches('.dayrow-rs > div')).toBe(false)
    expect(within(thu).getByText('Na urlopie: Marek Nowak')).toBeInTheDocument()
    expect(within(sat).queryByText(/Na urlopie/)).not.toBeInTheDocument()
    expect(within(sat).getByText('Twoja dostępność: Urlop')).toBeInTheDocument()
    expect(within(sun).queryByText(/Na urlopie/)).not.toBeInTheDocument()

    // A reader outside the rotation list has no mark of their own: every leave is a line.
    unmount()
    renderScreen(<CalendarDayList data={onLeave} displayName="Koordynator" gaps={[]} onSelectDay={vi.fn()} />)
    expect(within(items()[2]).getByText('Na urlopie: Anna Kowalska')).toBeInTheDocument()
  })

  it('looks every day up instead of searching the payload for it', () => {
    const days = Array.from({ length: 56 }, (_, index) => day(new Date(Date.UTC(2026, 8, 7 + index)).toISOString().slice(0, 10)))
    const long: CalendarData = {
      ...data,
      starts_on: days[0].service_date,
      ends_on: days[55].service_date,
      days,
      assignments: days.flatMap(({ service_date }) => [duty(service_date, 'primary', 'Anna Kowalska'), duty(service_date, 'secondary', 'Marek Nowak')]),
      availability: [{ member_id: 'm1', kind: 'prefer_not', starts_on: days[3].service_date, ends_on: days[9].service_date, entry_starts_on: days[3].service_date, entry_ends_on: days[9].service_date, entry_working_days: 1, note: null }],
    }
    // Count the searches of the payload's own lists, wherever they come from.
    let searches = 0
    for (const list of [long.assignments, long.availability] as unknown[][]) {
      for (const method of ['filter', 'find'] as const) {
        Object.defineProperty(list, method, {
          value: (...args: Parameters<unknown[]['filter']>) => {
            searches += 1
            return (Array.prototype[method] as (...rest: unknown[]) => unknown).apply(list, args)
          },
        })
      }
    }
    long.assignments.find(() => false)
    expect(searches).toBe(1)
    searches = 0
    renderScreen(<CalendarDayList data={long} displayName="Anna Kowalska" gaps={[]} onSelectDay={vi.fn()} />)
    expect(items()).toHaveLength(56)
    expect(within(items()[5]).getByText('Wolę nie')).toBeInTheDocument()

    // Not one search per day and role (168 of them).
    expect(searches).toBe(0)
  })
})
