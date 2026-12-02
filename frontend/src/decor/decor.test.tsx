import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { applyAccent } from '../accent'
import { Mark, RoleMark } from '../ui'
import { LoginCap, LoginNight, ProgressRider, StripDecor } from '.'

afterEach(() => applyAccent(''))

/** The mark as a screen draws it while <html> wears `accent`, once the
 *  decorations have loaded: `drawn` names what must be there by then. */
async function markWearing(accent: string, drawn: string) {
  act(() => applyAccent(accent))
  const { container } = render(<Mark />)
  await waitFor(() => expect(container.querySelector(drawn)).not.toBeNull())
  return container.querySelector('svg')!
}

describe('the logo mark on the days of an accent', () => {
  it('stays the plain mark on every other day', () => {
    const { container } = render(<Mark />)

    expect(container.querySelector('.fx')).toBeNull()
    expect(container.querySelectorAll('svg > *')).toHaveLength(3)
  })

  it('wears a hat through the winter season, over the whole mark', async () => {
    const mark = await markWearing('winter', '.fx-hat')

    expect(mark.querySelectorAll('.mark-box, .mark-line, .mark-dot')).toHaveLength(3)
    expect(mark.lastElementChild).toHaveClass('fx', 'fx-hat')
  })

  it.each([
    ['sparkle', '.fx-sparkle'],
    ['doughnut', '.fx-doughnut'],
    ['heart', '.fx-heart'],
    ['egg', '.fx-egg'],
  ])('carries the %s doodle on its day', async (doodle, drawn) => {
    const mark = await markWearing(doodle, drawn)

    expect(mark.querySelectorAll('.fx')).toHaveLength(1)
    expect(mark.querySelector(drawn)).toHaveClass('fx')
  })

  it('wears the hat and the doodle together on a day that has both', async () => {
    const mark = await markWearing('winter sparkle', '.fx-sparkle')

    expect(mark.querySelector('.fx-hat')).not.toBeNull()
  })

  it('is only turned over on 1 April: the stylesheet does it, and nothing is drawn', async () => {
    const mark = await markWearing('winter flip', '.fx-hat')

    expect(mark.querySelectorAll('.fx')).toHaveLength(1)
  })
})

describe('the winter decorations', () => {
  it('puts snow in the strip and a garland of lights under it, as decoration only', async () => {
    const { container } = render(<div className="now"><StripDecor /></div>)
    await waitFor(() => expect(container.querySelector('.fx-garland')).not.toBeNull())

    expect(container.querySelectorAll('.fx-strip-snow .fx-flake')).toHaveLength(34)
    expect(container.querySelectorAll('.fx-garland i')).toHaveLength(24)
    expect(container.querySelector('.fx-garland path')!.getAttribute('d')).toMatch(/^M0 1Q0\.5 15 1 1Q1\.5 15 2 1/)
    for (const layer of container.querySelectorAll('.now > *')) {
      expect(layer).toHaveClass('fx')
      expect(layer).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('lets the same snow fall on every rendering', async () => {
    const first = render(<StripDecor />)
    await waitFor(() => expect(first.container.querySelector('.fx-flake')).not.toBeNull())
    const second = render(<StripDecor />)
    await waitFor(() => expect(second.container.querySelector('.fx-flake')).not.toBeNull())

    expect(second.container.innerHTML).toBe(first.container.innerHTML)
    expect(first.container.querySelector<HTMLElement>('.fx-flake')!.style.getPropertyValue('--x')).toMatch(/^\d+\.\d\d%$/)
  })

  it('draws the winter night of the sign-in screen: stars, snow and a tree of role marks', async () => {
    const { container } = render(<LoginNight mark={(role) => <RoleMark role={role} size="sm" />} />)
    await waitFor(() => expect(container.querySelector('.fx-night')).not.toBeNull())

    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelectorAll('.fx-star')).toHaveLength(26)
    expect(container.querySelectorAll('.fx-sky .fx-flake')).toHaveLength(30)
    const rows = Array.from(container.querySelectorAll('.fx-tree-row'), (row) => row.textContent)
    expect(rows).toEqual(['P', 'SP', '11–19SP', 'P11–19SP', 'SPS11–19P'])
    // The tree lights up one mark after another, top to bottom.
    const delays = Array.from(container.querySelectorAll<HTMLElement>('.fx-tree-light'), (light) => light.style.getPropertyValue('--dl'))
    expect(delays).toHaveLength(15)
    expect(delays.slice(0, 3)).toEqual(['0.40s', '0.58s', '0.76s'])
  })

  it('lays snow along the whole top edge of the sign-in card', async () => {
    const { container } = render(<LoginCap />)
    await waitFor(() => expect(container.querySelector('.fx-cap')).not.toBeNull())

    const cap = container.querySelector('.fx-cap')!
    expect(cap).toHaveAttribute('aria-hidden', 'true')
    expect(cap.querySelector('path')!.getAttribute('d')).toMatch(/^M0 16C0 12 2 7\.2 7 7\.2 Q.* 347 7\.2C352 7\.2 354 12 354 16Z$/)
  })

  it('tells the sleigh how far the progress bar has come', async () => {
    const { container, rerender } = render(<ProgressRider progress={0} />)
    await waitFor(() => expect(container.querySelector('.fx-ride')).not.toBeNull())
    const ride = container.querySelector<HTMLElement>('.fx-ride')!

    expect(ride).toHaveAttribute('aria-hidden', 'true')
    expect(ride.style.getPropertyValue('--p')).toBe('0')
    rerender(<ProgressRider progress={43} />)
    expect(ride.style.getPropertyValue('--p')).toBe('43')
  })
})

describe('the accent stylesheet', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/decor/decor.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim()
  /** The top-level blocks as [the at-rule's prelude, its body]. */
  const blocks = css.split(/^(?=@media)/m).map((block): [string, string] => (
    [block.slice(0, block.indexOf('{')).trim(), block.slice(block.indexOf('{') + 1, block.lastIndexOf('}'))]
  ))

  it('styles the screen only, so a printout is the plain interface', () => {
    // Only an `@media` and its closing brace start a line, so no rule sits outside one.
    expect(css.split('\n').filter((line) => /^\S/.test(line) && !/^(@media .+ \{|\})$/.test(line))).toEqual([])
    expect(blocks.length).toBeGreaterThan(2)
    for (const [prelude] of blocks) expect(prelude).toMatch(/^@media (not screen|screen( and \(.+\))?)$/)

    const offScreen = blocks.filter(([prelude]) => prelude === '@media not screen')
    expect(offScreen).toHaveLength(1)
    expect(offScreen[0][1].replace(/\s+/g, ' ').trim()).toBe('.fx { display: none; }')
  })

  it('moves nothing unless the person allows motion', () => {
    const still = blocks.filter(([prelude]) => !prelude.includes('prefers-reduced-motion: no-preference'))
    const moving = blocks.filter(([prelude]) => prelude.includes('prefers-reduced-motion: no-preference'))

    expect(moving).toHaveLength(1)
    expect(moving[0][1]).toMatch(/animation:/)
    for (const [, body] of still) expect(body).not.toMatch(/animation|transition|@keyframes/)
  })

  it('names its colours through the accent tokens, never a literal', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/)
  })
})
