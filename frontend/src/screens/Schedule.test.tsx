import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes, useLocation } from 'react-router-dom'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { renderScreen } from '../test/render'
import { chooseFromMenu, openMenu } from '../test/menu'
import { ScheduleScreen } from './Schedule'
import { api } from '../api'
import type { CalendarData, PublishedSchedule, ScheduleSummary } from '../api'

// The suite clock is 2026-09-10 (src/test/setup.ts).

const publication = (over: Partial<PublishedSchedule> = {}): PublishedSchedule => ({
  generated_at: '2026-09-01T10:00:00Z',
  is_published: true,
  id: 's1',
  version: 7,
  published_at: '2026-09-02T20:30:00Z',
  starts_on: '2026-09-14',
  ends_on: '2026-10-03',
  assignments: [],
  current: [],
  today_is_day_off: false,
  today_holiday_name: null,
  ...over,
})

const calendar = (startsOn: string, endsOn: string): CalendarData => ({
  starts_on: startsOn,
  ends_on: endsOn,
  days: [{ service_date: startsOn, weekday: 'czw', is_day_off: false, holiday_name: null, published: true, events: [] }],
  members: [
    { id: 'm1', display_name: 'Anna Kowalska' },
    { id: 'm2', display_name: 'Marek Nowak' },
    { id: 'm3', display_name: 'Ola Wiśniewska' },
    { id: 'm4', display_name: 'Piotr Zieliński' },
  ],
  team_has_members: true,
  leaves: [],
  assignments: [],
  availability: [],
})

const emptyCalendar = (startsOn: string, endsOn: string): CalendarData => ({
  ...calendar(startsOn, endsOn),
  members: [],
  team_has_members: false,
  leaves: [],
})

const proposal: ScheduleSummary = {
  id: 'd8', name: 'Szkic', starts_on: '2026-10-04', ends_on: '2026-10-31', status: 'proposed', version: 8,
  rotation_mode: 'hybrid', solver_status: 'OPTIMAL', assignment_count: 84, override_count: 0, created_at: '2026-09-09T09:12:00Z',
}

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="url">{location.pathname}{location.search}</output>
}

function renderSchedule(route: string, props: Partial<Parameters<typeof ScheduleScreen>[0]> = {}) {
  return renderScreen(
    <Routes>
      <Route path="/grafik" element={<><ScheduleScreen role="coordinator" displayName="Ewa Maj" {...props} /><LocationProbe /></>} />
    </Routes>,
    { route },
  )
}

afterEach(() => vi.restoreAllMocks())

describe('ScheduleScreen header', () => {
  it('is titled "Grafik" and names the publication and the waiting proposal', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([proposal])
    renderSchedule('/grafik')

    expect(await screen.findByRole('heading', { level: 1, name: 'Grafik' })).toBeInTheDocument()
    expect(await screen.findByText(/Opublikowany 14 wrz – 3 paź \(publikacja z 2 wrz\) · propozycja 4 – 31 paź czeka na publikację/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Otwórz propozycję/ })).toHaveAttribute('href', '/generator?szkic=d8')
  })

  it('offers the next range when no proposal waits, and no coordinator actions to a member', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    const drafts = vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    const { unmount } = renderSchedule('/grafik')
    expect(await screen.findByRole('link', { name: /Generuj kolejny zakres/ })).toHaveAttribute('href', '/generator?od=2026-10-04&do=2026-10-31')
    unmount()

    renderSchedule('/grafik', { role: 'member', hasTeamMember: true })
    // The ICS export waits in the matrix's "more" menu, not in the header.
    const menu = await openMenu('Więcej')
    expect(within(menu).getByRole('menuitem', { name: 'Subskrypcja ICS' })).toHaveAttribute('href', '/moje#ics')
    expect(screen.queryByRole('link', { name: /Subskrypcja ICS/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Generuj kolejny zakres/ })).not.toBeInTheDocument()
    // A member's screen never asks for the drafts.
    expect(drafts).toHaveBeenCalledTimes(1)
  })
})

describe('ScheduleScreen range in the URL', () => {
  it('names the range and the rotation in the section heading, without a risk row', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-14&zoom=8')

    expect(await screen.findByRole('heading', { level: 2, name: '14 wrz – 8 lis' })).toBeInTheDocument()
    expect(await screen.findByText(/^8 tygodni · 4 osoby w rotacji/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '8 tyg.' })).toBeChecked()
    await waitFor(() => expect(api.calendar).toHaveBeenCalledWith('2026-09-14', '2026-11-08'))
    expect(screen.queryByRole('list', { name: 'Ryzyka w zakresie' })).not.toBeInTheDocument()
  })

  it('writes the start and the zoom to the address when the controls change', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik')
    await screen.findByRole('heading', { level: 2, name: '10 wrz – 3 paź' })

    fireEvent.click(screen.getByRole('radio', { name: '2 tyg.' }))
    expect(await screen.findByRole('heading', { level: 2, name: '10 – 23 wrz' })).toBeInTheDocument()
    expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-09-10&zoom=2')

    fireEvent.click(screen.getByRole('button', { name: 'Cofnij o tydzień' }))
    expect(await screen.findByRole('heading', { level: 2, name: '3 – 16 wrz' })).toBeInTheDocument()
    expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-09-03&zoom=2')

    fireEvent.click(screen.getByRole('button', { name: 'dziś' }))
    expect(await screen.findByRole('heading', { level: 2, name: '10 – 23 wrz' })).toBeInTheDocument()
    expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-09-10&zoom=2')
  })

  it('keeps every step of quick clicks made before the range renders', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik')
    await screen.findByRole('heading', { level: 2, name: '10 wrz – 3 paź' })

    // One task: the back steps start from the two-week window the zoom wrote.
    act(() => {
      fireEvent.click(screen.getByRole('radio', { name: '2 tyg.' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cofnij o tydzień' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cofnij o tydzień' }))
    })
    expect(await screen.findByRole('heading', { level: 2, name: '27 sie – 9 wrz' })).toBeInTheDocument()
    expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-08-27&zoom=2')
  })

  it('keeps "only on duty" in the address, so a refresh keeps the filter', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-10&zoom=2&tylko=z-dyzurem')
    const menu = await openMenu('Więcej')
    const filter = within(menu).getByRole('menuitemcheckbox', { name: 'Tylko z dyżurem' })
    expect(filter).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(filter)
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent(/^\/grafik\?od=2026-09-10&zoom=2$/))
    // An on/off setting keeps the menu open.
    fireEvent.click(filter)
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-09-10&zoom=2&tylko=z-dyzurem'))
  })

  it('keeps the matrix or list view in the address, so a refresh, Back and Forward show it again', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    const { router } = renderSchedule('/grafik?od=2026-09-10&zoom=2&widok=lista')
    expect(await screen.findByRole('list', { name: 'Grafik dzień po dniu' })).toBeInTheDocument()

    const menu = await openMenu('Więcej')
    fireEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Lista dni' }))
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-09-10&zoom=2&widok=macierz'))
    expect(await screen.findByRole('region', { name: 'Macierz grafiku' })).toBeInTheDocument()
    fireEvent.keyDown(menu, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    // Moving the window keeps the view.
    fireEvent.click(screen.getByRole('button', { name: 'Cofnij o tydzień' }))
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-09-03&zoom=2&widok=macierz'))

    await act(() => router.navigate('/grafik?od=2026-09-03&zoom=2&widok=lista'))
    expect(await screen.findByRole('list', { name: 'Grafik dzień po dniu' })).toBeInTheDocument()
    await act(() => router.navigate(-1))
    expect(await screen.findByRole('region', { name: 'Macierz grafiku' })).toBeInTheDocument()
    await act(() => router.navigate(1))
    expect(await screen.findByRole('list', { name: 'Grafik dzień po dniu' })).toBeInTheDocument()
  })

  it('still honours an older link with od and do', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    const calendarCall = vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-01&do=2026-09-21')

    expect(await screen.findByRole('heading', { level: 2, name: '1 – 21 wrz' })).toBeInTheDocument()
    await waitFor(() => expect(calendarCall).toHaveBeenCalledWith('2026-09-01', '2026-09-21'))
    expect(screen.getByRole('radio', { name: '4 tyg.' })).toBeChecked()
  })

  it('opens around a day chosen in the command palette', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    const calendarCall = vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?dzien=2026-09-24')

    expect(await screen.findByRole('heading', { level: 2, name: '17 wrz – 14 paź' })).toBeInTheDocument()
    await waitFor(() => expect(calendarCall).toHaveBeenCalledWith('2026-09-17', '2026-10-14'))
  })

  it.each([
    ['a start', '/grafik?od=2026-13-45'],
    ['a focused day', '/grafik?dzien=2026-13-45'],
  ])('falls back to today on %s that looks like a date but does not exist', async (_, route) => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    const calendarCall = vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule(route)

    expect(await screen.findByRole('heading', { level: 2, name: '10 wrz – 3 paź' })).toBeInTheDocument()
    await waitFor(() => expect(calendarCall).toHaveBeenCalledWith('2026-09-10', '2026-10-03'))
  })

  it('ignores an end that does not exist and keeps the start', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    const calendarCall = vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-01&do=2026-13-45')

    expect(await screen.findByRole('heading', { level: 2, name: '1 – 28 wrz' })).toBeInTheDocument()
    await waitFor(() => expect(calendarCall).toHaveBeenCalledWith('2026-09-01', '2026-09-28'))
  })

  // Grafik is the free-navigation view: its zoom and arrows are how one reaches
  // ranges that do hold people, so they stay visible next to the empty state
  // even when nobody is in the rotation (unlike "Teraz", which hides them).
  it('keeps the zoom and week controls next to the empty state with nobody in the rotation', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => emptyCalendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-14&zoom=4')

    expect(await screen.findByText('Brak osób w rotacji')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '2 tyg.' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '4 tyg.' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '8 tyg.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cofnij o tydzień' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'dziś' })).toBeInTheDocument()
  })

  it('opens the legend from its link and toggles the day list', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik')
    await screen.findByRole('region', { name: 'Macierz grafiku' })

    await chooseFromMenu('Więcej', 'Legenda')
    const legend = await screen.findByRole('dialog', { name: 'Legenda' })
    expect(within(legend).getByText(/po korekcie koordynatora/)).toBeInTheDocument()
    fireEvent.keyDown(legend, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Legenda' })).not.toBeInTheDocument())
    // An on/off setting keeps the menu open, so the effect shows behind it.
    const menu = await openMenu('Więcej')
    const toggle = within(menu).getByRole('menuitemcheckbox', { name: 'Lista dni' })
    fireEvent.click(toggle)
    const list = await screen.findByRole('list', { name: 'Grafik dzień po dniu' })
    // The list is grouped by ISO week, each heading naming its Monday-Sunday span.
    expect(within(list).getByText('Tydzień 37 · 7 – 13 wrz')).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    expect(await screen.findByRole('region', { name: 'Macierz grafiku' })).toBeInTheDocument()
  })

  it('names the days without full coverage in the section heading and opens the first of them', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-14&zoom=8')

    const first = await screen.findByRole('button', { name: '1 dzień bez pełnej obsady, pierwszy 14-09' })
    expect(first).toHaveClass('link-btn')
    expect(first.closest('.sech-meta')).toHaveTextContent('8 tygodni · 4 osoby w rotacji · 1 dzień bez pełnej obsady, pierwszy 14-09')
    fireEvent.click(first)
    expect(await screen.findByRole('dialog', { name: /^pon 14-09-2026/ })).toBeInTheDocument()
  })

  it('says nothing of gaps in a fully staffed range', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => ({
      ...calendar(a, b),
      assignments: (['primary', 'secondary', 'late_shift'] as const).map((role, index) => ({
        service_date: a, role, assignee_name: `Osoba ${index}`, member_id: `m${index + 1}`, is_override: false, schedule_id: 's1', schedule_version: 4, change_kind: null,
      })),
    }))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-14&zoom=8')
    expect(await screen.findByText('8 tygodni · 4 osoby w rotacji')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /bez pełnej obsady/ })).not.toBeInTheDocument()
  })
})

// What the API sends once the last published day has passed: nothing ahead is
// published, only where the last publication ended.
const ended = publication({
  is_published: false, id: null, version: null, starts_on: null, ends_on: null, assignments: [],
  last_published_ends_on: '2026-08-31',
})

describe('ScheduleScreen default range and header states', () => {
  it('stops the default range at four weeks when the publication reaches further', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication({ ends_on: '2026-11-30', last_published_ends_on: '2026-11-30' }))
    const calendarCall = vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik')

    expect(await screen.findByRole('heading', { level: 2, name: '10 wrz – 7 paź' })).toBeInTheDocument()
    await waitFor(() => expect(calendarCall).toHaveBeenCalledWith('2026-09-10', '2026-10-07'))
    expect(screen.queryByText(/Opublikowany grafik skończył się/)).not.toBeInTheDocument()
  })

  it('shows four weeks, a warning and the generator path when the publication has ended', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(ended)
    const calendarCall = vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik')

    expect(await screen.findByRole('heading', { level: 2, name: '10 wrz – 7 paź' })).toBeInTheDocument()
    await waitFor(() => expect(calendarCall).toHaveBeenCalledWith('2026-09-10', '2026-10-07'))
    expect(screen.getByText('Opublikowany grafik skończył się 31-08-2026.')).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: 'Generuj kolejny zakres' })
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/generator', '/generator'])
    expect(screen.getByRole('radio', { name: '4 tyg.' })).toBeChecked()
  })

  it('points an ended publication at the waiting proposal', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(ended)
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([proposal])
    renderSchedule('/grafik')

    expect(await screen.findByText('Opublikowany grafik skończył się 31-08-2026.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByRole('link', { name: /Otwórz propozycję/ })).toHaveLength(2))
    expect(screen.queryByRole('link', { name: 'Generuj kolejny zakres' })).not.toBeInTheDocument()
  })

  it('does not call for a decision on a draft left over days published since', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication({ last_published_ends_on: '2026-10-03' }))
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([
      { ...proposal, id: 'd7', status: 'draft', starts_on: '2026-09-14', ends_on: '2026-10-03' },
    ])
    renderSchedule('/grafik')

    expect(await screen.findByText('Opublikowany 14 wrz – 3 paź (publikacja z 2 wrz)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Generuj kolejny zakres' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Otwórz propozycję/ })).not.toBeInTheDocument()
  })

  it('still names a draft that reaches past the published days', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication({ last_published_ends_on: '2026-10-03' }))
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([{ ...proposal, id: 'd9', status: 'draft' }])
    renderSchedule('/grafik')

    expect(await screen.findByText(/szkic 4 – 31 paź czeka na akceptację/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Otwórz propozycję/ })).toHaveAttribute('href', '/generator?szkic=d9')
  })

  it('warns a member about an ended publication without the generator path', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(ended)
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    renderSchedule('/grafik', { role: 'member' })

    expect(await screen.findByText('Opublikowany grafik skończył się 31-08-2026.')).toBeInTheDocument()
    expect(screen.queryByText('Opublikuj kolejny zakres.')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Generuj kolejny zakres' })).not.toBeInTheDocument()
  })

  it('says nothing is published and names a plain draft without pushing it', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication({ is_published: false, id: null, version: null, starts_on: null, ends_on: null }))
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([{ ...proposal, id: 'd9', status: 'draft' }])
    renderSchedule('/grafik')

    expect(await screen.findByText('Brak opublikowanego grafiku · szkic 4 – 31 paź czeka na akceptację')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Otwórz propozycję/ })).toHaveAttribute('href', '/generator?szkic=d9')
    expect(await screen.findByRole('heading', { level: 2, name: '10 wrz – 7 paź' })).toBeInTheDocument()
  })

  it('offers the generator without a range when nothing is published', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication({ is_published: false, id: null, version: null, starts_on: null, ends_on: null }))
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik')

    expect(await screen.findByRole('link', { name: /Generuj kolejny zakres/ })).toHaveAttribute('href', '/generator')
  })

  it('picks the two-week zoom for a short range and eight weeks for a long one', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    const { unmount } = renderSchedule('/grafik?od=2026-09-14&do=2026-09-20')
    expect(await screen.findByRole('heading', { level: 2, name: '14 – 20 wrz' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '2 tyg.' })).toBeChecked()
    unmount()

    renderSchedule('/grafik?od=2026-09-14&do=2026-10-31')
    expect(await screen.findByRole('heading', { level: 2, name: '14 wrz – 31 paź' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '8 tyg.' })).toBeChecked()
  })

  it('explains an end before the start instead of drawing the matrix', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    const calendarCall = vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-20&do=2026-09-14')

    expect(await screen.findByText('Data „do” jest wcześniejsza niż „od”.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Macierz grafiku' })).not.toBeInTheDocument()
    expect(calendarCall).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Pokaż od dziś' }))
    expect(await screen.findByRole('heading', { level: 2, name: '10 wrz – 7 paź' })).toBeInTheDocument()
    expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-09-10&zoom=4')
  })

  it('shows the highlighted person as a chip that clears the highlight', async () => {
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    // jsdom has no scrollIntoView; the matrix scrolls the highlighted row into view.
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      renderSchedule('/grafik?od=2026-09-14&osoba=Marek%20Nowak')
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' }))

      fireEvent.click(screen.getByRole('button', { name: 'Wyłącz podświetlenie: Marek Nowak' }))
      await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('/grafik?od=2026-09-14'))
      expect(screen.getByTestId('url')).not.toHaveTextContent('osoba')
      expect(screen.queryByRole('button', { name: /Wyłącz podświetlenie/ })).not.toBeInTheDocument()
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })
})

describe('ScheduleScreen layout', () => {
  it('opens as a day list on a narrow screen', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-14')

    expect(await screen.findByRole('list', { name: 'Grafik dzień po dniu' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Macierz grafiku' })).not.toBeInTheDocument()
  })

  it('opens the matrix the address names on a narrow screen', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue(publication())
    vi.spyOn(api, 'calendar').mockImplementation(async (a, b) => calendar(a, b))
    vi.spyOn(api, 'draftSchedules').mockResolvedValue([])
    renderSchedule('/grafik?od=2026-09-14&widok=macierz')

    expect(await screen.findByRole('region', { name: 'Macierz grafiku' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Grafik dzień po dniu' })).not.toBeInTheDocument()
  })
})
