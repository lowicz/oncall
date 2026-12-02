import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router-dom'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { renderScreen } from '../test/render'
import { AppShell } from './AppShell'
import { MoreScreen } from '../screens/More'
import { api } from '../api'
import type { Accent, ShareSession, SwapRequest } from '../api'
import { ACCENT_STORAGE_KEY } from '../accent'
import { Access } from '../lib/nav'

const swap = (over: Partial<SwapRequest> & { id: string }): SwapRequest => ({
  schedule_id: 's1',
  service_date: '2026-09-14',
  role: 'primary',
  requester_name: 'Anna Kowalska',
  replacement_name: 'Piotr Zieliński',
  status: 'pending_replacement',
  note: null,
  decision_note: null,
  created_at: '2026-09-01T10:00:00Z',
  ...over,
})

const PHOTO = 'data:image/png;base64,iVBORw0KGgo='

function renderShell(
  access: Access,
  displayName = 'Piotr Zieliński',
  share: ShareSession | null = null,
  version: string | null = '1.4.0',
  avatar: string | null = null,
  route = '/',
  subtitle = '',
  accent: Accent[] = [],
) {
  // `null`: the configuration never arrives, as in the first moments after
  // the page loads.
  vi.spyOn(api, 'publicConfig').mockImplementation(() => (
    version === null
      ? new Promise(() => {})
      : Promise.resolve({ ldap_enabled: false, app_name: 'On-call', app_subtitle: subtitle, accent, version, audit_retention_days: 365, login_audit_retention_days: 90, undo_window_seconds: 10, sso_enabled: false })
  ))
  vi.spyOn(api, 'publishedSchedule').mockResolvedValue({
    generated_at: '2026-09-01T10:00:00Z',
    is_published: true,
    id: 's1',
    version: 1,
    starts_on: '2026-09-01',
    ends_on: '2026-09-30',
    assignments: [],
    current: [],
    today_is_day_off: false,
    today_holiday_name: null,
  })
  return renderScreen(
    <Routes>
      <Route element={<AppShell displayName={displayName} avatar={avatar} access={access} share={share} />}>
        <Route path="*" element={<div>treść</div>} />
      </Route>
    </Routes>,
    { route },
  )
}

/** jsdom has no layout; the shell reads the viewport through matchMedia. */
function pretendNarrow(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: query.includes('max-width: 900px') ? matches : false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

afterEach(() => vi.restoreAllMocks())

describe('AppShell navigation', () => {
  it('hides entries the role cannot reach', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false })
    expect(await screen.findByRole('link', { name: /Teraz/ })).toBeInTheDocument()
    // A viewer must not see navigation to unavailable features.
    expect(screen.queryByRole('link', { name: /Zamiany/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Generator/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Osoby/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Administracja')).not.toBeInTheDocument()
  })

  it('gives a coordinator the coordination section but not the administration one', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'coordinator', hasTeamMember: false })
    expect(await screen.findByRole('link', { name: /Generator/ })).toBeInTheDocument()
    expect(screen.getByText('Koordynacja')).toBeInTheDocument()
    expect(screen.queryByText('Administracja')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Osoby/ })).not.toBeInTheDocument()
    // "Moje" is also where a coordinator files availability on behalf of a
    // member who cannot reach the system.
    expect(screen.getByRole('link', { name: /^Moje/ })).toBeInTheDocument()
  })

  it('gives an admin the administration section', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'admin', hasTeamMember: false })
    expect(await screen.findByRole('link', { name: /Osoby/ })).toBeInTheDocument()
    expect(screen.getByText('Administracja')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Audyt/ })).toBeInTheDocument()
  })

  it('does not query swaps for a viewer', async () => {
    const swaps = vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false })
    await screen.findByRole('link', { name: /Teraz/ })
    expect(swaps).not.toHaveBeenCalled()
  })

  it('names the viewer link and its range in a banner, with no rail', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false }, 'Odbiorca', {
      label: 'Audyt',
      starts_on: '2026-09-05',
      ends_on: '2026-10-02',
      expires_at: '2026-10-03T00:00:00Z',
    })

    expect(await screen.findByText(/zakres 05-09-2026 – 02-10-2026/)).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Główna nawigacja' })).not.toBeInTheDocument()
  })

  it('badges the swaps entry with the count awaiting this person', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([
      swap({ id: '1', replacement_name: 'Piotr Zieliński' }),
      swap({ id: '2', replacement_name: 'Piotr Zieliński' }),
      swap({ id: '3', replacement_name: 'Ktoś inny' }),
      swap({ id: '4', status: 'approved' }),
      // Past its day: nobody can decide on it any more.
      swap({ id: '5', replacement_name: 'Piotr Zieliński', service_date: '2026-09-09' }),
    ])
    renderShell({ role: 'member', hasTeamMember: true })
    const link = await screen.findByRole('link', { name: /Zamiany/ })
    await waitFor(() => expect(link.querySelector('.nav-cnt')?.textContent).toBe('2'))
  })

  it('shows no count when nothing awaits a decision', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([swap({ id: '1', status: 'approved' })])
    renderShell({ role: 'member', hasTeamMember: true })
    const link = await screen.findByRole('link', { name: /Zamiany/ })
    await waitFor(() => expect(api.swaps).toHaveBeenCalled())
    expect(link.querySelector('.nav-cnt')).not.toBeInTheDocument()
  })
})

describe('AppShell documentation entrypoint', () => {
  it('links to the rendered documentation from the rail', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false })
    const link = await screen.findByRole('link', { name: 'Dokumentacja' })
    // A real anchor, not a router NavLink: /docs/ is static HTML served by the
    // same nginx, and the router would bounce an unknown path to the dashboard.
    expect(link).toHaveAttribute('href', '/docs/')
  })

  it('offers it to every role, including one with no administration section', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true })
    expect(await screen.findByRole('link', { name: 'Dokumentacja' })).toBeInTheDocument()
  })
})

describe('AppShell on a phone', () => {
  it('replaces the rail with bottom tabs and a „Więcej” screen', async () => {
    pretendNarrow(true)
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false })
    const tabs = await screen.findByRole('navigation', { name: 'Nawigacja dolna' })
    expect(tabs).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Główna nawigacja' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Więcej/ })).toHaveAttribute('href', '/wiecej')
  })

  it('names the member screen in short on its tab', async () => {
    pretendNarrow(true)
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true })
    const tabs = await screen.findByRole('navigation', { name: 'Nawigacja dolna' })
    expect(within(tabs).getAllByRole('link').map((link) => link.textContent)).toEqual(['Teraz', 'Grafik', 'Moje', 'Zamiany', 'Więcej'])
  })

  it('renders no bottom tabs on a desktop', async () => {
    pretendNarrow(false)
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false })
    await screen.findByRole('navigation', { name: 'Główna nawigacja' })
    expect(screen.queryByRole('navigation', { name: 'Nawigacja dolna' })).not.toBeInTheDocument()
  })
})

describe('AppShell avatar', () => {
  const trigger = () => screen.findByRole('button', { name: /^Konto: / })

  it('shows the initials when there is no photo', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false })
    const button = await trigger()
    expect(button).toHaveTextContent('PZ')
    expect(button.querySelector('img')).not.toBeInTheDocument()
  })

  it('shows the photo from the directory instead of the initials', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false }, 'Piotr Zieliński', null, '1.4.0', PHOTO)
    const button = await trigger()
    const image = button.querySelector('img')
    expect(image).toHaveAttribute('src', PHOTO)
    // Decorative: the button already names the person.
    expect(image).toHaveAttribute('alt', '')
    expect(button).not.toHaveTextContent('PZ')
    expect(button).toHaveAccessibleName('Konto: Piotr Zieliński')
  })

  it('falls back to the initials when the browser cannot show the photo', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false }, 'Piotr Zieliński', null, '1.4.0', PHOTO)
    const button = await trigger()
    fireEvent.error(button.querySelector('img')!)
    expect(button).toHaveTextContent('PZ')
    expect(button.querySelector('img')).not.toBeInTheDocument()
  })
})

describe('MoreScreen identity', () => {
  it('shows the same photo as the account menu', async () => {
    renderScreen(<MoreScreen displayName="Ola Zielińska" avatar={PHOTO} access={{ role: 'member', hasTeamMember: true }} />)
    const heading = await screen.findByRole('heading', { name: /Ola Zielińska/ })
    expect(heading.querySelector('img')).toHaveAttribute('src', PHOTO)
    expect(heading).not.toHaveTextContent('OZ')
  })

  it('names the logged-in person and the role, and repeats the documentation link', async () => {
    renderScreen(<MoreScreen displayName="Ola Zielińska" access={{ role: 'coordinator', hasTeamMember: true }} />)
    expect(await screen.findByRole('heading', { name: /Ola Zielińska/ })).toBeInTheDocument()
    expect(screen.getByText('Koordynator')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Dokumentacja/ })).toHaveAttribute('href', '/docs/')
    // Screens the four tabs do not hold are listed here.
    expect(screen.getByRole('link', { name: /Generator/ })).toHaveAttribute('href', '/generator')
  })

  it('does not repeat the role when the display name already reads as the role (QA7-L16)', async () => {
    renderScreen(<MoreScreen displayName="Administrator" access={{ role: 'admin', hasTeamMember: false }} />)
    expect(await screen.findAllByText('Administrator')).toHaveLength(1)
  })
})

describe('AppShell account menu', () => {
  const openMenu = async () => {
    const trigger = await screen.findByRole('button', { name: /^Konto: / })
    fireEvent.click(trigger)
    return screen.findByRole('menu')
  }

  it('opens on the avatar with the theme, the density and the way out', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'admin', hasTeamMember: false }, 'Administrator')
    const menu = await openMenu()
    // The regression: Base UI threw on the group labels and React unmounted
    // the whole application, leaving a blank page after this click.
    expect(within(menu).getByText('Motyw')).toBeInTheDocument()
    expect(within(menu).getByRole('menuitemradio', { name: 'Ciemny' })).toHaveAttribute('aria-checked', 'true')
    expect(within(menu).getByRole('menuitemradio', { name: 'Zwarta' })).toHaveAttribute('aria-checked', 'false')
    expect(within(menu).getByRole('menuitem', { name: /Wyloguj/ })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Główna nawigacja' })).toBeInTheDocument()
  })

  it('switches the theme without closing the menu', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true })
    const menu = await openMenu()
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Jasny' }))
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('light'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(within(screen.getByRole('menu')).getByRole('menuitemradio', { name: 'Jasny' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitemradio', { name: 'Zwarta' }))
    await waitFor(() => expect(document.documentElement.getAttribute('data-density')).toBe('compact'))
  })

  it('logs out from the menu', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    const logout = vi.spyOn(api, 'logout').mockImplementation(() => new Promise(() => {}))
    renderShell({ role: 'member', hasTeamMember: true })
    const menu = await openMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Wyloguj/ }))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('reaches the same menu from the phone top bar', async () => {
    pretendNarrow(true)
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true })
    // No "Teraz" strip on a phone: the dashboard carries the duties as cards.
    await screen.findByRole('navigation', { name: 'Nawigacja dolna' })
    expect(screen.queryByRole('region', { name: 'Dyżur teraz' })).not.toBeInTheDocument()
    expect(screen.getByRole('banner')).toHaveTextContent('Teraz')
    const menu = await openMenu()
    expect(within(menu).getByRole('menuitem', { name: /Wyloguj/ })).toBeInTheDocument()
  })
})

describe('AppShell seasonal accent', () => {
  const SHARE: ShareSession = { label: 'Audyt', starts_on: '2026-09-05', ends_on: '2026-10-02', expires_at: '2026-10-03T00:00:00Z' }
  const inWinter = (share: ShareSession | null = null) => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    return renderShell({ role: 'member', hasTeamMember: true }, 'Piotr Zieliński', share, '1.4.0', null, '/', '', ['winter'])
  }
  const openMenu = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^Konto: / }))
    return screen.findByRole('menu')
  }
  const worn = () => document.documentElement.getAttribute('data-accent')

  it('wears what today carries: a hat on the mark, snow in the strip and lights under it', async () => {
    const { container, unmount } = inWinter()

    await waitFor(() => expect(worn()).toBe('winter'))
    await waitFor(() => expect(container.querySelector('.rail .mark .fx-hat')).not.toBeNull())
    const strip = screen.getByRole('region', { name: 'Dyżur teraz' })
    await waitFor(() => expect(strip.querySelector('.fx-garland')).not.toBeNull())
    expect(strip.querySelector('.fx-strip-snow')).not.toBeNull()

    unmount()
    expect(worn()).toBeNull()
  })

  it('stays plain on a day the deployment decorates nothing, and offers no switch', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    const { container } = renderShell({ role: 'member', hasTeamMember: true })
    const menu = await openMenu()

    expect(within(menu).queryByText('Ozdoby')).not.toBeInTheDocument()
    expect(container.querySelector('.fx')).toBeNull()
    expect(worn()).toBeNull()
  })

  it('lets a person turn the decorations off for their own browser, and on again', async () => {
    const { container } = inWinter()
    await waitFor(() => expect(container.querySelector('.fx-garland')).not.toBeNull())
    const menu = await openMenu()

    expect(within(menu).getByText('Ozdoby')).toBeInTheDocument()
    expect(within(menu).getByRole('menuitemradio', { name: 'Włączone' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Wyłączone' }))

    await waitFor(() => expect(worn()).toBeNull())
    expect(container.querySelector('.fx')).toBeNull()
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('off')
    // The menu stays open, as it does for the theme, so the choice can be undone at once.
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitemradio', { name: 'Włączone' }))
    await waitFor(() => expect(worn()).toBe('winter'))
  })

  it('never decorates a share-link session, and offers it no switch', async () => {
    const { container } = inWinter(SHARE)
    const menu = await openMenu()

    expect(within(menu).getByRole('menuitemradio', { name: 'Ciemny' })).toBeInTheDocument()
    expect(within(menu).queryByText('Ozdoby')).not.toBeInTheDocument()
    expect(worn()).toBeNull()
    expect(container.querySelector('.fx')).toBeNull()
  })

  it('puts the hat on the mark of the phone top bar, where there is no strip to decorate', async () => {
    pretendNarrow(true)
    const { container } = inWinter()

    await waitFor(() => expect(container.querySelector('.mob-top .mark .fx-hat')).not.toBeNull())
    expect(container.querySelector('.fx-garland')).toBeNull()
  })
})

describe('AppShell version', () => {
  const openMenu = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^Konto: / }))
    return screen.findByRole('menu')
  }

  it('names the release running at the foot of the rail', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false })
    const line = await screen.findByText('Wersja 1.4.0')
    expect(line.closest('.rail-foot')).not.toBeNull()
  })

  it('closes the account menu with it, so a phone finds it without the rail', async () => {
    pretendNarrow(true)
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true })
    await screen.findByRole('navigation', { name: 'Nawigacja dolna' })
    expect(screen.queryByText('Wersja 1.4.0')).not.toBeInTheDocument()
    const menu = await openMenu()
    expect(within(menu).getByText('Wersja 1.4.0')).toBeInTheDocument()
  })

  it('shows it to a share-link session, which has no rail either', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false }, 'Odbiorca', {
      label: 'Audyt', starts_on: '2026-09-05', ends_on: '2026-10-02', expires_at: '2026-10-03T00:00:00Z',
    })
    await screen.findByText(/zakres 05-09-2026/)
    const menu = await openMenu()
    expect(within(menu).getByText('Wersja 1.4.0')).toBeInTheDocument()
  })

  it('shows no version line until the configuration has arrived', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false }, 'Piotr Zieliński', null, null)
    await screen.findByRole('link', { name: /Teraz/ })
    expect(screen.queryByText(/^Wersja/)).not.toBeInTheDocument()
    const menu = await openMenu()
    expect(within(menu).queryByText(/^Wersja/)).not.toBeInTheDocument()
  })

  it('lists it on the phone „Więcej” screen under the application settings', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue({
      ldap_enabled: false, app_name: 'On-call', app_subtitle: '', accent: [], version: '1.4.0', audit_retention_days: 365, login_audit_retention_days: 90, undo_window_seconds: 10, sso_enabled: false,
    })
    renderScreen(<MoreScreen displayName="Ola Zielińska" access={{ role: 'member', hasTeamMember: true }} />)
    expect(await screen.findByText('1.4.0')).toBeInTheDocument()
    expect(screen.getByText('Wersja')).toBeInTheDocument()
  })
})

describe('AppShell error boundary', () => {
  function Broken(): never {
    throw new Error('kaboom')
  }

  it('keeps the rail and names the error when a screen throws', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue({
      generated_at: '2026-09-01T10:00:00Z', is_published: false, id: null, version: null, starts_on: null, ends_on: null,
      assignments: [], current: [], today_is_day_off: false, today_holiday_name: null,
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderScreen(
      <Routes>
        <Route element={<AppShell displayName="Ola" access={{ role: 'member', hasTeamMember: true }} share={null} />}>
          <Route path="*" element={<Broken />} />
        </Route>
      </Routes>,
    )
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Ten ekran przestał działać')
    expect(alert).toHaveTextContent('Error: kaboom')
    expect(screen.getByRole('navigation', { name: 'Główna nawigacja' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Odśwież stronę' })).toBeInTheDocument()
  })

  it('renders the next screen after navigating away from one that threw', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    vi.spyOn(api, 'publishedSchedule').mockResolvedValue({
      generated_at: '2026-09-01T10:00:00Z', is_published: false, id: null, version: null, starts_on: null, ends_on: null,
      assignments: [], current: [], today_is_day_off: false, today_holiday_name: null,
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderScreen(
      <Routes>
        <Route element={<AppShell displayName="Ola" access={{ role: 'member', hasTeamMember: true }} share={null} />}>
          <Route path="/zepsute" element={<Broken />} />
          <Route path="*" element={<div>ekran działa</div>} />
        </Route>
      </Routes>,
      { route: '/zepsute' },
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Ten ekran przestał działać')
    // The rail stays usable; following it must reset the boundary, not keep the
    // fallback for the boundary's whole lifetime.
    fireEvent.click(screen.getByRole('link', { name: /Teraz/ }))
    expect(await screen.findByText('ekran działa')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('AppShell command palette', () => {
  const palette = () => screen.findByRole('combobox', { name: 'Szukaj' })

  it('opens and closes on Ctrl K and opens on Cmd K', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true })
    await screen.findByRole('navigation', { name: 'Główna nawigacja' })

    fireEvent.keyDown(window, { key: 'k' })
    expect(screen.queryByRole('combobox', { name: 'Szukaj' })).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'K', ctrlKey: true })
    expect(await palette()).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Szukaj' })).not.toBeInTheDocument())
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    expect(await palette()).toBeInTheDocument()
  })

  it('opens from the strip, the rail and the account menu', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true })

    // The strip's pill is named by what it shows and described by what it searches.
    const search = await screen.findByRole('button', { name: 'Szukaj…' })
    expect(search).toHaveAccessibleDescription('Szukaj osoby, dnia, ekranu lub akcji')
    fireEvent.click(search)
    fireEvent.keyDown(await palette(), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Szukaj' })).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /^Paleta/ }))
    fireEvent.keyDown(await palette(), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Szukaj' })).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /^Konto: / }))
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: /Paleta poleceń/ }))
    expect(await palette()).toBeInTheDocument()
  })

  it('opens from the phone top bar', async () => {
    pretendNarrow(true)
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Szukaj osoby, dnia, ekranu lub akcji' }))
    expect(await palette()).toBeInTheDocument()
  })

  it('offers no palette to a share-link session', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'viewer', hasTeamMember: false }, 'Odbiorca', {
      label: 'Audyt', starts_on: '2026-09-05', ends_on: '2026-10-02', expires_at: '2026-10-03T00:00:00Z',
    })
    await screen.findByText(/zakres 05-09-2026/)
    expect(screen.queryByRole('button', { name: 'Szukaj…' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Konto: / }))
    expect(within(await screen.findByRole('menu')).queryByRole('menuitem', { name: /Paleta poleceń/ })).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('combobox', { name: 'Szukaj' })).not.toBeInTheDocument()
  })
})

describe('AppShell titles and state', () => {
  it('names the brand subtitle in the rail and the screen in the tab title', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true }, 'Piotr Zieliński', null, '1.4.0', null, '/grafik', 'Zespół sieci')
    expect(await screen.findByText('Zespół sieci')).toHaveClass('brand-sub')
    await waitFor(() => expect(document.title).toBe('Grafik · On-call'))
  })

  it('names the „Więcej” screen on a phone and marks its tab', async () => {
    pretendNarrow(true)
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true }, 'Piotr Zieliński', null, '1.4.0', null, '/wiecej')
    expect(await screen.findByRole('banner')).toHaveTextContent('Więcej')
    expect(screen.getByRole('link', { name: /Więcej/ })).toHaveClass('active')
    await waitFor(() => expect(document.title).toBe('Więcej · On-call'))
  })

  it('falls back to the product name for a path that names no screen', async () => {
    pretendNarrow(true)
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    renderShell({ role: 'member', hasTeamMember: true }, 'Piotr Zieliński', null, '1.4.0', null, '/nieznane')
    expect(await screen.findByRole('banner')).toHaveTextContent('On-call')
    await waitFor(() => expect(document.title).toBe('On-call'))
  })

  it('badges the swaps tab on a phone', async () => {
    pretendNarrow(true)
    vi.spyOn(api, 'swaps').mockResolvedValue([swap({ id: '1' })])
    renderShell({ role: 'member', hasTeamMember: true })
    const tabs = await screen.findByRole('navigation', { name: 'Nawigacja dolna' })
    const link = within(tabs).getByRole('link', { name: /Zamiany/ })
    await waitFor(() => expect(link.querySelector('.nav-cnt')?.textContent).toBe('1'))
  })

  it('announces the logout, then forgets the session and goes to the start page', async () => {
    vi.spyOn(api, 'swaps').mockResolvedValue([])
    let finish: () => void = () => {}
    vi.spyOn(api, 'logout').mockImplementation(() => new Promise<void>((resolve) => { finish = resolve }))
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { value: { ...original, assign }, configurable: true })
    try {
      renderShell({ role: 'member', hasTeamMember: true })
      fireEvent.click(await screen.findByRole('button', { name: /^Konto: / }))
      fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: /Wyloguj/ }))
      expect(await screen.findByText('Wylogowuję')).toBeInTheDocument()
      finish()
      await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    } finally {
      Object.defineProperty(window, 'location', { value: original, configurable: true })
    }
  })
})
