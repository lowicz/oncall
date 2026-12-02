import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ACCENT_STORAGE_KEY, applyAccent, readAccentPreference, setAccentPreference, useAccent, useAccentPreference } from './accent'

afterEach(() => applyAccent(''))

function Worn() {
  return <output aria-label="worn">{useAccent().join('+')}</output>
}

function Switch() {
  const [preference, setPreference] = useAccentPreference()
  return <button type="button" onClick={() => setPreference(preference === 'on' ? 'off' : 'on')}>{preference}</button>
}

describe('the seasonal accent', () => {
  it('is worn by nothing until a screen puts it on', () => {
    render(<Worn />)

    expect(screen.getByLabelText('worn')).toHaveTextContent('')
    expect(document.documentElement).not.toHaveAttribute('data-accent')
  })

  it('reaches every reader through one attribute on <html>, and leaves the same way', () => {
    render(<Worn />)

    act(() => applyAccent('winter sparkle'))
    expect(document.documentElement).toHaveAttribute('data-accent', 'winter sparkle')
    expect(screen.getByLabelText('worn')).toHaveTextContent('winter+sparkle')

    act(() => applyAccent(''))
    expect(document.documentElement).not.toHaveAttribute('data-accent')
    expect(screen.getByLabelText('worn')).toHaveTextContent('')
  })

  it('stops telling a reader that has left the screen', () => {
    const { unmount } = render(<Worn />)
    unmount()

    expect(() => act(() => applyAccent('winter'))).not.toThrow()
  })
})

describe('the personal switch of the decorations', () => {
  it('is on unless this browser turned it off', () => {
    expect(readAccentPreference()).toBe('on')

    window.localStorage.setItem(ACCENT_STORAGE_KEY, 'whatever')
    expect(readAccentPreference()).toBe('on')

    window.localStorage.setItem(ACCENT_STORAGE_KEY, 'off')
    expect(readAccentPreference()).toBe('off')
  })

  it('is remembered in the browser and seen at once by whoever shows it', () => {
    render(<Switch />)

    fireEvent.click(screen.getByRole('button', { name: 'on' }))
    expect(screen.getByRole('button', { name: 'off' })).toBeInTheDocument()
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('off')

    act(() => setAccentPreference('on'))
    expect(screen.getByRole('button', { name: 'on' })).toBeInTheDocument()
  })

  it('still switches for this page in a browser that cannot store the choice', () => {
    window.localStorage.setItem(ACCENT_STORAGE_KEY, 'on')
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    render(<Switch />)

    fireEvent.click(screen.getByRole('button', { name: 'on' }))
    expect(screen.getByRole('button', { name: 'off' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'off' }))
    expect(screen.getByRole('button', { name: 'on' })).toBeInTheDocument()

    full.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'on' }))
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('off')
  })
})
