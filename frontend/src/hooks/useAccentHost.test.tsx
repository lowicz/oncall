import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import { api } from '../api'
import type { Accent, PublicConfig } from '../api'
import { ACCENT_STORAGE_KEY, setAccentPreference } from '../accent'
import { renderScreen } from '../test/render'
import { useAccentHost, useAccentOffered } from './useAccentHost'

const config = (accent: Accent[]): PublicConfig => ({
  ldap_enabled: false, sso_enabled: false, app_name: 'On-call', app_subtitle: '', accent, version: '1.4.0',
  audit_retention_days: 365, login_audit_retention_days: 90, undo_window_seconds: 10,
})

afterEach(() => vi.restoreAllMocks())

function Host({ allowed = true }: { allowed?: boolean }) {
  useAccentHost(allowed)
  return <output aria-label="offered">{String(useAccentOffered(allowed))}</output>
}

const worn = () => document.documentElement.getAttribute('data-accent')

describe('useAccentHost', () => {
  it('puts what today carries on the screen that hosts it, and takes it off when the screen leaves', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config(['winter', 'sparkle']))
    const { unmount } = renderScreen(<Host />)

    await waitFor(() => expect(worn()).toBe('winter sparkle'))
    expect(screen.getByLabelText('offered')).toHaveTextContent('true')

    unmount()
    expect(worn()).toBeNull()
  })

  it('wears nothing on a day the deployment offers nothing', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config([]))
    const { queryClient } = renderScreen(<Host />)

    await waitFor(() => expect(queryClient.getQueryData(['public-config'])).toBeDefined())
    expect(worn()).toBeNull()
    expect(screen.getByLabelText('offered')).toHaveTextContent('false')
  })

  it('wears nothing before the configuration has arrived', () => {
    vi.spyOn(api, 'publicConfig').mockReturnValue(new Promise(() => {}))
    renderScreen(<Host />)

    expect(worn()).toBeNull()
    expect(screen.getByLabelText('offered')).toHaveTextContent('false')
  })

  it('never dresses a screen that may not wear it, such as a share-link session', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config(['winter']))
    const { queryClient } = renderScreen(<Host allowed={false} />)

    await waitFor(() => expect(queryClient.getQueryData(['public-config'])).toBeDefined())
    expect(worn()).toBeNull()
    expect(screen.getByLabelText('offered')).toHaveTextContent('false')
  })

  it('leaves the screen plain for a person who turned the decorations off, until they turn them on again', async () => {
    window.localStorage.setItem(ACCENT_STORAGE_KEY, 'off')
    vi.spyOn(api, 'publicConfig').mockResolvedValue(config(['winter']))
    renderScreen(<Host />)

    expect(await screen.findByText('true')).toBeInTheDocument()
    expect(worn()).toBeNull()

    act(() => setAccentPreference('on'))
    await waitFor(() => expect(worn()).toBe('winter'))
  })
})
