import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { api } from '../api'
import type { Accent } from '../api'
import { ACCENT_STORAGE_KEY } from '../accent'
import { renderScreen } from '../test/render'
import { useUnsavedChanges } from '../hooks/useUnsavedChanges'
import { MoreScreen } from './More'

const config = (version: string, accent: Accent[] = []) => ({
  app_name: 'On-call', app_subtitle: '', accent, ldap_enabled: false, version, audit_retention_days: 365, login_audit_retention_days: 90, undo_window_seconds: 10, sso_enabled: false,
})

afterEach(() => vi.restoreAllMocks())

function DirtyForm() {
  useUnsavedChanges(true)
  return null
}

const unloadPrevented = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('MoreScreen', () => {
  it('lists only the groups a member can open', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config('1.4.0'))
    renderScreen(<MoreScreen displayName="Ola Zielińska" access={{ role: 'member', hasTeamMember: true }} />)

    expect(await screen.findByRole('heading', { name: 'Koordynacja' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Sprawiedliwość/ })).toHaveAttribute('href', '/sprawiedliwosc')
    expect(screen.queryByRole('link', { name: /Generator/ })).not.toBeInTheDocument()
    // The four tabs hold every everyday screen, and a member has no administration.
    expect(screen.queryByRole('heading', { name: 'Codziennie' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Administracja' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Aplikacja' })).toBeInTheDocument()
  })

  it('gives an admin the administration screens', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config('1.4.0'))
    renderScreen(<MoreScreen displayName="Ewa Maj" access={{ role: 'admin', hasTeamMember: true }} />)

    expect(await screen.findByRole('heading', { name: 'Administracja' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Osoby/ })).toHaveAttribute('href', '/osoby')
    expect(screen.getByRole('link', { name: /Audyt/ })).toHaveAttribute('href', '/audyt')
  })

  it('names the role under the name, unless the name already reads as the role', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config('1.4.0'))
    const { unmount } = renderScreen(<MoreScreen displayName="Ewa Maj" access={{ role: 'admin', hasTeamMember: true }} />)
    expect(await screen.findByText('Administrator')).toBeInTheDocument()
    unmount()

    renderScreen(<MoreScreen displayName="Administrator" access={{ role: 'admin', hasTeamMember: false }} />)
    expect(await screen.findAllByText('Administrator')).toHaveLength(1)
  })

  it('shows no version row when the API names no version', async () => {
    const publicConfig = vi.spyOn(api, 'publicConfig').mockResolvedValue(config(''))
    renderScreen(<MoreScreen displayName="Ola Zielińska" access={{ role: 'member', hasTeamMember: true }} />)

    await waitFor(() => expect(publicConfig).toHaveBeenCalled())
    expect(await screen.findByText('Sesja')).toBeInTheDocument()
    expect(screen.queryByText('Wersja')).not.toBeInTheDocument()
  })

  it('signs out and reloads the application from its root, past unsaved work', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config('1.4.0'))
    const logout = vi.spyOn(api, 'logout').mockResolvedValue(undefined)
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { value: { ...original, assign }, configurable: true })
    try {
      renderScreen(<><MoreScreen displayName="Ola Zielińska" access={{ role: 'member', hasTeamMember: true }} /><DirtyForm /></>)
      const signOut = await screen.findByRole('button', { name: /Wyloguj/ })
      expect(unloadPrevented()).toBe(true)
      fireEvent.click(signOut)
      await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
      expect(logout).toHaveBeenCalledTimes(1)
      // The session is gone: a "Leave site?" prompt here could only strand the user.
      expect(unloadPrevented()).toBe(false)
    } finally {
      Object.defineProperty(window, 'location', { value: original, configurable: true })
    }
  })
})

describe('MoreScreen seasonal decorations', () => {
  it('offers the personal switch on the days there is something to switch', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config('1.4.0', ['winter']))
    renderScreen(<MoreScreen displayName="Ola Zielińska" access={{ role: 'member', hasTeamMember: true }} />)

    const group = await screen.findByRole('radiogroup', { name: 'Ozdoby' })
    expect(within(group).getByRole('radio', { name: 'Włączone' })).toBeChecked()
    fireEvent.click(within(group).getByRole('radio', { name: 'Wyłączone' }))

    expect(within(group).getByRole('radio', { name: 'Wyłączone' })).toBeChecked()
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('off')
  })

  it('offers a share-link session no switch, because it never wears the accent', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config('1.4.0', ['winter']))
    renderScreen(
      <MoreScreen
        displayName="Audyt"
        access={{ role: 'viewer', hasTeamMember: false }}
        share={{ label: 'Audyt', starts_on: '2026-09-05', ends_on: '2026-10-02', expires_at: '2026-10-03T00:00:00Z' }}
      />,
    )

    expect(await screen.findByText('1.4.0')).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Ozdoby' })).not.toBeInTheDocument()
  })

  it('offers nothing on an ordinary day', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config('1.4.0'))
    renderScreen(<MoreScreen displayName="Ola Zielińska" access={{ role: 'member', hasTeamMember: true }} />)

    expect(await screen.findByText('1.4.0')).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Motyw' })).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Ozdoby' })).not.toBeInTheDocument()
  })
})
