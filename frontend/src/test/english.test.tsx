/**
 * The interface in English: the second language, chosen explicitly, and the
 * switch back. The Polish wording itself is locked by `polish-baseline`; this
 * checks that choosing English changes the words, the document's language
 * and nothing that was not asked for.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { api } from '../api'
import { renderScreen } from './render'
import { Login } from '../screens/Login'
import { AvailabilityMark } from '../ui'
import { DEFAULT_LANGUAGE, applyLanguage, messages, setLanguage } from '../i18n'

const en = messages('en')
const pl = messages('pl')

afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
  applyLanguage(DEFAULT_LANGUAGE)
})

describe('the English interface', () => {
  it('shows the sign-in screen in English once English is chosen', () => {
    setLanguage('en')
    renderScreen(<Login />)

    expect(document.documentElement.lang).toBe('en')
    expect(screen.getByRole('heading', { name: en.auth.headline })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.auth.signIn })).toBeInTheDocument()
    expect(screen.getByLabelText(en.auth.username)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: pl.auth.signIn })).not.toBeInTheDocument()
    // The catalogs really differ where it matters.
    expect(en.auth.signIn).not.toBe(pl.auth.signIn)
  })

  it('offers single sign-on in English, with its refusal', async () => {
    vi.spyOn(api, 'publicConfig').mockResolvedValue({
      ldap_enabled: false, app_name: 'On-call', app_subtitle: '', accent: [], version: '1.4.0', audit_retention_days: 365, login_audit_retention_days: 90, undo_window_seconds: 10, sso_enabled: true,
    })
    setLanguage('en')
    renderScreen(<Login />, { route: '/?sso=no_account' })

    expect(await screen.findByRole('link', { name: en.auth.sso.button })).toBeInTheDocument()
    expect(screen.getByText(en.auth.sso.or)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(en.auth.sso.errors.no_account.title)
    expect(screen.queryByText(pl.auth.sso.button)).not.toBeInTheDocument()
    expect(en.auth.sso.button).not.toBe(pl.auth.sso.button)
  })

  it('marks each kind of availability with its own letter, none of them a role letter', () => {
    setLanguage('en')
    renderScreen(<>{(['unavailable', 'leave', 'prefer_not', 'prefer'] as const).map((kind) => <AvailabilityMark key={kind} kind={kind} />)}</>)

    expect(['Unavailable', 'Leave', 'Prefer not', 'Willing'].map((name) => screen.getByTitle(name).textContent)).toEqual(['N', 'L', 'W', 'C'])
  })

  it('switches back to Polish from the language control, live', () => {
    setLanguage('en')
    renderScreen(<Login expired />)
    expect(screen.getByText(en.auth.sessionExpired)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Polski' }))

    expect(document.documentElement.lang).toBe('pl')
    expect(window.localStorage.getItem('oncall-language')).toBe('pl')
    expect(screen.getByText(pl.auth.sessionExpired)).toBeInTheDocument()
    expect(screen.queryByText(en.auth.sessionExpired)).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Polski' })).toHaveAttribute('aria-checked', 'true')
  })
})
