import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { renderScreen } from '../test/render'
import { loadRealStylesheet } from '../test/stylesheet'
import { LeavePanel } from './LeavePanel'
import { ApiError, api } from '../api'
import type { CalendarData } from '../api'

// The suite clock is 2026-09-10 (src/test/setup.ts), a Thursday: the panel
// reads 10 September to 10 October.
type Leave = CalendarData['leaves'][number]

const PEOPLE: Record<string, string> = { m1: 'Anna Kowalska', m2: 'Marek Nowak', m3: 'Piotr Zieliński', m4: 'Ola Lis', m5: 'Jan Kot' }

/** A leave as the calendar gives it: whole, with the duties nobody took over. */
const leave = (member_id: string, starts_on: string, ends_on: string, working_days: number, duties: Leave['duties'] = []): Leave => ({
  member_id, display_name: PEOPLE[member_id], starts_on, ends_on, working_days, duties,
})

const duty = (service_date: string, role: 'primary' | 'secondary' | 'late_shift') => ({ service_date, role })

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
  leaves: [],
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
      availability: [{ member_id: 'm1', kind: 'unavailable', starts_on: '2026-09-14', ends_on: '2026-09-15', entry_starts_on: '2026-09-14', entry_ends_on: '2026-09-15', note: null }],
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    expect(await within(region).findByText('Nikt nie ma urlopu w najbliższych 30 dniach.')).toBeInTheDocument()
    expect(within(region).queryByText(/Dziś/)).not.toBeInTheDocument()
    expect(names(region)).toEqual([])
  })

  it('answers today first, then lists a coming leave with its dates and working days', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({ leaves: [leave('m3', '2026-09-23', '2026-10-01', 7)] }))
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
      leaves: [
        // The order of today's roles in the payload is not the order a day reads them in.
        leave('m2', '2026-09-07', '2026-09-11', 5, [duty('2026-09-10', 'late_shift'), duty('2026-09-10', 'secondary'), duty('2026-09-11', 'primary')]),
        leave('m1', '2026-09-10', '2026-09-10', 1),
      ],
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

  it('gives each leave of one person its own row and its own duties', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      leaves: [
        leave('m2', '2026-09-21', '2026-09-22', 2, [duty('2026-09-21', 'secondary')]),
        leave('m2', '2026-09-14', '2026-09-18', 5, [duty('2026-09-18', 'primary')]),
      ],
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    const first = (await within(region).findByText('pon 14 – pt 18 wrz · 5 dni roboczych')).closest('.list-row') as HTMLElement
    expect(within(first).getByText('1 dyżur bez zastępstwa')).toBeInTheDocument()
    const second = within(region).getByText('pon 21 – wt 22 wrz · 2 dni robocze').closest('.list-row') as HTMLElement
    expect(within(second).getByRole('link')).toHaveAttribute('href', '/grafik?dzien=2026-09-21')
    expect(names(region)).toEqual(['Marek Nowak', 'Marek Nowak'])
  })

  it('puts running leaves first by their end, then coming ones by their start, a leave with open duties leading its group', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      leaves: [
        leave('m1', '2026-09-28', '2026-09-30', 3),
        leave('m2', '2026-10-05', '2026-10-06', 2, [duty('2026-10-05', 'primary')]),
        leave('m3', '2026-09-08', '2026-09-18', 9),
        leave('m4', '2026-09-09', '2026-09-11', 3),
        leave('m5', '2026-09-01', '2026-09-25', 19, [duty('2026-09-14', 'secondary')]),
        leave('m1', '2026-09-21', '2026-09-21', 1),
      ],
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    await within(region).findByText(/Dziś na urlopie/)
    expect(names(region)).toEqual(['Jan Kot', 'Ola Lis', 'Piotr Zieliński', 'Marek Nowak', 'Anna Kowalska', 'Anna Kowalska'])
  })

  it('never cuts off a leave with duties to hand over, however many leaves stand before it', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      leaves: [
        ...['11', '14', '15', '16', '17', '18'].map((day, index) => leave('m1', `2026-09-0${index + 1}`, `2026-09-${day}`, 1)),
        ...['12', '13', '14', '15', '16', '17'].map((day) => leave('m2', `2026-09-${day}`, `2026-09-${day}`, 1, [duty(`2026-09-${day}`, 'primary')])),
        leave('m3', '2026-09-30', '2026-09-30', 1),
      ],
    }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    expect(await within(region).findByRole('button', { name: 'Pokaż wszystkie (13)' })).toBeInTheDocument()
    expect(within(region).getAllByText('1 dyżur bez zastępstwa')).toHaveLength(6)
    expect(within(region).getAllByRole('link')).toHaveLength(6)
    // The limit of five is for the leaves with nothing to hand over.
    expect(names(region)).toEqual([...Array(5).fill('Anna Kowalska'), ...Array(6).fill('Marek Nowak')])
  })

  it('lists five leaves and opens the rest on request', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({
      leaves: ['14', '16', '18', '22', '24', '28', '30'].map((day) => leave('m1', `2026-09-${day}`, `2026-09-${day}`, 1)),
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

  it('gives the real dates and the duties of a leave that reaches past the 30 days', async () => {
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({ leaves: [leave('m1', '2026-10-05', '2027-01-08', 66, [duty('2026-12-21', 'primary')])] }))
    renderScreen(<LeavePanel />)

    const region = await panel()
    expect(await within(region).findByText('pon 5 paź 2026 – pt 8 sty 2027 · 66 dni roboczych')).toBeInTheDocument()
    expect(within(region).getByText('1 dyżur bez zastępstwa')).toBeInTheDocument()
    expect(within(region).getByRole('link')).toHaveAttribute('href', '/grafik?dzien=2026-12-21')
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
    vi.spyOn(api, 'calendar').mockResolvedValue(calendar({ leaves: [leave('m1', '2026-09-14', '2026-09-14', 1)] }))
    renderScreen(<LeavePanel />)

    const name = (await within(await panel()).findByText('Anna Kowalska')).closest('.leaves-name') as HTMLElement
    expect(getComputedStyle(name)).toMatchObject({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })
    // The row wraps by its own room: as a two-column grid the tags and the
    // button kept their width and squeezed the name and the dates to a sliver.
    expect(getComputedStyle(name.closest('.list-row') as HTMLElement)).toMatchObject({ display: 'flex', flexWrap: 'wrap' })
    expect(getComputedStyle(name.closest('.list-main') as HTMLElement).flex).toBe('1 1 260px')
    // The line that answers today is not cut, so a one-word name has to break in it.
    expect(getComputedStyle(name.closest('.list-main') as HTMLElement).overflowWrap).toBe('anywhere')
    // A column that may grow to fit its rows took the width of the longest name,
    // and the panel clipped the tags and the buttons of every row.
    expect(getComputedStyle(name.closest('.list') as HTMLElement).gridTemplateColumns).toBe('minmax(0px, 1fr)')
  })
})
