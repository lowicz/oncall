import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { renderScreen } from '../test/render'
import { loadRealStylesheet } from '../test/stylesheet'
import { LeavePanel } from './LeavePanel'
import { ApiError, api } from '../api'
import type { CalendarData } from '../api'

// The suite clock is 2026-09-10 (src/test/setup.ts), a Thursday: the panel
// reads 10 September to 10 October.
type Entry = CalendarData['availability'][number]

/** A leave as the calendar gives it: cut to the days read, with its whole dates beside. */
const leave = (member_id: string, starts: string, ends: string, working: number, over: Partial<Entry> = {}): Entry => ({
  member_id,
  kind: 'leave',
  starts_on: starts < '2026-09-10' ? '2026-09-10' : starts,
  ends_on: ends > '2026-10-10' ? '2026-10-10' : ends,
  entry_starts_on: starts,
  entry_ends_on: ends,
  entry_working_days: working,
  note: null,
  ...over,
})

const duty = (service_date: string, role: 'primary' | 'secondary' | 'late_shift', member_id = 'm2', assignee_name = 'Marek Nowak'): CalendarData['assignments'][number] => ({
  service_date, role, assignee_name, member_id, is_override: false, schedule_id: 's1', schedule_version: 1, change_kind: null,
})

const calendar = (over: Partial<CalendarData> = {}): CalendarData => ({
  starts_on: '2026-09-10',
  ends_on: '2026-10-10',
  days: Array.from({ length: 31 }, (_, index) => {
    const service_date = new Date(Date.UTC(2026, 8, 10 + index)).toISOString().slice(0, 10)
    return { service_date, weekday: '', is_day_off: false, holiday_name: null, published: true, events: [] }
  }),
  members: [
    { id: 'm1', display_name: 'Anna Kowalska' },
    { id: 'm2', display_name: 'Marek Nowak' },
    { id: 'm3', display_name: 'Piotr Zieliński' },
  ],
  team_has_members: true,
  assignments: [],
  availability: [],
  ...over,
})

const panel = () => screen.findByRole('region', { name: 'Urlopy · najbliższe 30 dni' })
/** The names of the leave rows, top to bottom, without the first row that answers today. */
const names = (region: HTMLElement) => Array.from(region.querySelectorAll('.leaves-name')).map((node) => node.textContent?.replace('UUrlop ', ''))

afterEach(() => vi.restoreAllMocks())

describe('LeavePanel', () => {
  it('reads today and the next 30 days on its own and holds two rows while it waits', async () => {
    let arrive: (data: CalendarData) => void = () => {}
    const load = vi.spyOn(api, 'calendar').mockImplementation(() => new Promise((resolve) => { arrive = resolve }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    expect(load).toHaveBeenCalledWith('2026-09-10', '2026-10-10')
    expect(region).toHaveAttribute('aria-busy', 'true')
    expect(within(region).getByRole('status', { name: 'Wczytywanie urlopów…' }).querySelectorAll('.sk')).toHaveLength(2)

    arrive(calendar())
    await waitFor(() => expect(region).not.toHaveAttribute('aria-busy'))
    expect(within(region).queryByRole('status')).not.toBeInTheDocument()
  })

  it('says in one line that nobody has leave, and never that everybody is present', async () => {
    // "Nie mogę" is a constraint on a day at work, not an absence: the panel lists leave only.
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      availability: [leave('m1', '2026-09-14', '2026-09-15', 2, { kind: 'unavailable' })],
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    expect(await within(region).findByText('Nikt nie ma urlopu w najbliższych 30 dniach.')).toBeInTheDocument()
    expect(within(region).queryByText(/Dziś/)).not.toBeInTheDocument()
    expect(names(region)).toEqual([])
  })

  it('answers today first, then lists a coming leave with its dates and working days', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({ availability: [leave('m3', '2026-09-23', '2026-10-01', 7)] }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    expect(await within(region).findByText('Dziś nikt nie jest na urlopie')).toBeInTheDocument()
    expect(names(region)).toEqual(['Piotr Zieliński'])
    expect(within(region).getByText('śr 23 wrz – czw 1 paź · 7 dni roboczych')).toBeInTheDocument()
    // The mark carries the word, not only the letter and its colour.
    expect(within(region).getByText('Urlop')).toHaveClass('sr-only')
    // A leave with nothing to do carries no tag and no button.
    expect(within(region).queryByText('trwa')).not.toBeInTheDocument()
    expect(within(region).queryByRole('link')).not.toBeInTheDocument()
    expect(region.querySelector('.list-aside')).toBeNull()
  })

  it('names who is on leave today, until when, and the duties of today nobody took over', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      availability: [leave('m2', '2026-09-07', '2026-09-11', 5), leave('m1', '2026-09-10', '2026-09-10', 1)],
      // The payload's order is not the order a day reads its roles in.
      assignments: [duty('2026-09-11', 'primary'), duty('2026-09-10', 'late_shift'), duty('2026-09-10', 'secondary'), duty('2026-09-10', 'primary', 'm3', 'Piotr Zieliński')],
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    expect(await within(region).findByText(
      'Dziś na urlopie: Marek Nowak (do pt 11 wrz) · ma SECONDARY i 11–19 bez zastępstwa, Anna Kowalska (do czw 10 wrz)',
    )).toBeInTheDocument()
    // The whole leave, not the part from today on.
    const row = within(region).getByText('pon 7 – pt 11 wrz · 5 dni roboczych').closest('.list-row') as HTMLElement
    expect(within(row).getByText('trwa')).toBeInTheDocument()
    expect(within(row).getByText('3 dyżury bez zastępstwa')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'Pokaż pierwszą kolizję: Marek Nowak, czw 10 wrz' })).toHaveAttribute('href', '/grafik?dzien=2026-09-10')
    expect(within(row).getByRole('link')).toHaveTextContent('Pokaż pierwszą kolizję')
    // A one-day leave of today runs too, with nothing to hand over.
    const single = within(region).getByText('czw 10 wrz · 1 dzień roboczy').closest('.list-row') as HTMLElement
    expect(within(single).getByText('trwa')).toBeInTheDocument()
    expect(within(single).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows entries that touch as one leave and entries a weekend apart as two', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      availability: [
        // Painted in two strokes, in whatever order the payload has them.
        leave('m2', '2026-09-17', '2026-09-18', 2),
        leave('m2', '2026-09-14', '2026-09-16', 3),
        // The weekend of 19 - 20 September is open to a duty, so the next week is its own leave.
        leave('m2', '2026-09-21', '2026-09-22', 2),
        // Another person's leave that begins the day after is not joined to it.
        leave('m3', '2026-09-23', '2026-09-23', 1),
      ],
      assignments: [duty('2026-09-18', 'primary'), duty('2026-09-19', 'primary'), duty('2026-09-21', 'secondary')],
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    const first = (await within(region).findByText('pon 14 – pt 18 wrz · 5 dni roboczych')).closest('.list-row') as HTMLElement
    expect(within(first).getByText('1 dyżur bez zastępstwa')).toBeInTheDocument()
    const second = within(region).getByText('pon 21 – wt 22 wrz · 2 dni robocze').closest('.list-row') as HTMLElement
    expect(within(second).getByRole('link')).toHaveAttribute('href', '/grafik?dzien=2026-09-21')
    expect(within(region).getByText('śr 23 wrz · 1 dzień roboczy')).toBeInTheDocument()
    expect(names(region)).toEqual(['Marek Nowak', 'Marek Nowak', 'Piotr Zieliński'])
  })

  it('puts running leaves first by their end, then coming ones by their start, a leave with open duties leading its group', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      members: [
        { id: 'm1', display_name: 'Anna Kowalska' },
        { id: 'm2', display_name: 'Marek Nowak' },
        { id: 'm3', display_name: 'Piotr Zieliński' },
        { id: 'm4', display_name: 'Ola Lis' },
        { id: 'm5', display_name: 'Jan Kot' },
      ],
      availability: [
        leave('m1', '2026-09-28', '2026-09-30', 3),
        leave('m2', '2026-10-05', '2026-10-06', 2),
        leave('m3', '2026-09-08', '2026-09-18', 9),
        leave('m4', '2026-09-09', '2026-09-11', 3),
        leave('m5', '2026-09-01', '2026-09-25', 19),
        // A stale entry of somebody the calendar no longer lists still reads as a leave.
        leave('gone', '2026-09-21', '2026-09-21', 1),
      ],
      assignments: [duty('2026-10-05', 'primary'), duty('2026-09-14', 'secondary', 'm5', 'Jan Kot')],
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    await within(region).findByText(/Dziś na urlopie/)
    fireEvent.click(within(region).getByRole('button', { name: 'Pokaż wszystkie (6)' }))
    expect(names(region)).toEqual(['Jan Kot', 'Ola Lis', 'Piotr Zieliński', 'Marek Nowak', 'nieznana osoba', 'Anna Kowalska'])
  })

  it('lists five leaves and opens the rest on request', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      availability: ['14', '16', '18', '22', '24', '28', '30'].map((day) => leave('m1', `2026-09-${day}`, `2026-09-${day}`, 1)),
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    const more = await within(region).findByRole('button', { name: 'Pokaż wszystkie (7)' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(names(region)).toHaveLength(5)

    fireEvent.click(more)
    expect(names(region)).toHaveLength(7)
    const fewer = within(region).getByRole('button', { name: 'Pokaż mniej' })
    expect(fewer).toHaveAttribute('aria-expanded', 'true')
    // The same button, so the keyboard keeps its place.
    expect(fewer).toBe(more)

    fireEvent.click(fewer)
    expect(names(region)).toHaveLength(5)
  })

  it('gives the real dates of a leave that reaches past the days read', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({ availability: [leave('m1', '2026-10-05', '2027-01-08', 66)] }))
    renderScreen(<LeavePanel />)

    expect(await within(await panel()).findByText('pon 5 paź 2026 – pt 8 sty 2027 · 66 dni roboczych')).toBeInTheDocument()
  })

  it('keeps a failed read inside the panel, with the way to try again', async () => {
    const load = vi.spyOn(api, 'calendar').mockRejectedValueOnce(new ApiError('Serwer nie odpowiada', 503))
    renderScreen(<LeavePanel />)

    const region = await panel()
    const alert = await within(region).findByRole('alert')
    expect(alert).toHaveTextContent('Serwer nie odpowiada')

    load.mockResolvedValue(calendar())
    fireEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }))
    expect(await within(region).findByText('Nikt nie ma urlopu w najbliższych 30 dniach.')).toBeInTheDocument()
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('cuts a long name, and lets the tags go under it when the row is too narrow for both', async () => {
    loadRealStylesheet()
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({ availability: [leave('m1', '2026-09-14', '2026-09-14', 1)] }))
    renderScreen(<LeavePanel />)

    const name = (await within(await panel()).findByText('Anna Kowalska')).closest('.leaves-name') as HTMLElement
    expect(getComputedStyle(name)).toMatchObject({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })
    // The row wraps by its own room: as a two-column grid the tags and the
    // button kept their width and squeezed the name and the dates to a sliver.
    expect(getComputedStyle(name.closest('.list-row') as HTMLElement)).toMatchObject({ display: 'flex', flexWrap: 'wrap' })
    expect(getComputedStyle(name.closest('.list-main') as HTMLElement).flex).toBe('1 1 260px')
  })
})
