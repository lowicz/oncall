import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { applyAccent } from '../accent'
import { HOVERED, loadAccentStylesheet } from '../test/stylesheet'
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

    expect(container.querySelector('.fx-strip-snow .fx-flake')).not.toBeNull()
    // About twenty lights.
    const lights = container.querySelectorAll('.fx-garland i').length
    expect(lights).toBeGreaterThanOrEqual(18)
    expect(lights).toBeLessThanOrEqual(24)
    for (const layer of container.querySelectorAll('.now > *')) {
      expect(layer).toHaveClass('fx')
      expect(layer).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('draws the same snow and stars every time the page is loaded', async () => {
    const load = async () => {
      vi.resetModules()
      const art = await import('./art')
      const { container } = render(
        <>
          <art.StripDecor />
          <art.LoginNight mark={() => null} />
        </>,
      )
      return ['.fx-strip-snow', '.fx-sky'].map((layer) => container.querySelector(layer)!)
    }
    const first = await load()
    const second = await load()

    for (const [index, layer] of first.entries()) {
      expect(layer.querySelector('.fx-flake')).not.toBeNull()
      expect(second[index].innerHTML).toBe(layer.innerHTML)
    }
    expect(first[1].querySelector('.fx-star')).not.toBeNull()
  })

  it('draws the winter night of the sign-in screen: stars, snow and a tree of role marks', async () => {
    const { container } = render(<LoginNight mark={(role) => <RoleMark role={role} size="sm" />} />)
    await waitFor(() => expect(container.querySelector('.fx-night')).not.toBeNull())

    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.fx-star')).not.toBeNull()
    expect(container.querySelector('.fx-sky .fx-flake')).not.toBeNull()
    const marks = Array.from(container.querySelectorAll('.fx-tree-light'), (light) => light.textContent)
    expect(new Set(marks)).toEqual(new Set(['P', 'S', '11–19']))
    // Each light is somewhere else in its twinkle when the screen opens.
    const starts = Array.from(container.querySelectorAll<HTMLElement>('.fx-tree-light'), (light) => light.style.getPropertyValue('--dl'))
    expect(new Set(starts).size).toBe(starts.length)
  })

  it('lays snow on the sign-in card', async () => {
    const { container } = render(<LoginCap />)
    await waitFor(() => expect(container.querySelector('.fx-cap')).not.toBeNull())

    expect(container.querySelector('.fx-cap')).toHaveAttribute('aria-hidden', 'true')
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

/** Every drawing at once, on a day that carries all the marks' doodles. */
async function everyDrawing() {
  act(() => applyAccent('winter sparkle doughnut heart egg'))
  const { container } = render(
    <>
      <Mark />
      <div className="now"><StripDecor /></div>
      <div className="login">
        <LoginNight mark={(role) => <RoleMark role={role} size="sm" />} />
        <LoginCap />
      </div>
      <ProgressRider progress={43} />
    </>,
  )
  await waitFor(() => {
    for (const drawn of ['.fx-hat', '.fx-sparkle', '.fx-doughnut', '.fx-heart', '.fx-egg', '.fx-garland', '.fx-night', '.fx-cap', '.fx-ride']) {
      expect(container.querySelector(drawn)).not.toBeNull()
    }
  })
  return container
}

const moves = (element: Element) => {
  const { animationName, transitionDuration } = getComputedStyle(element)
  return !['', 'none'].includes(animationName) || !['', '0s'].includes(transitionDuration)
}

const nods = (hat: Element) => getComputedStyle(hat).animationName.split(', ')

/** Each place that shows the logo: the class it is drawn in, and the part that the pointer passes over. */
const LOGOS = [
  ['the rail', 'brand', '.brand'],
  ['the bar of a narrow window', 'mob-top', '.mark'],
  ['the sign-in screen', 'login-box', '.mark'],
]

/** The hat on a logo, with the pointer still elsewhere. */
async function hatOn(place: string, target: string) {
  act(() => applyAccent('winter'))
  const { container } = render(<div className={place}><Mark /></div>)
  await waitFor(() => expect(container.querySelector('.fx-hat')).not.toBeNull())
  const hovered = container.querySelector(target)!
  return {
    hat: container.querySelector('.fx-hat')!,
    enter: () => hovered.classList.add(HOVERED),
    leave: () => hovered.classList.remove(HOVERED),
  }
}

describe('the accent as the stylesheet draws it', () => {
  it.each([
    ['sparkle', '.fx-sparkle', { '.mark-dot': 'none', '.mark-line': 'inline' }],
    ['heart', '.fx-heart', { '.mark-dot': 'none', '.mark-line': 'inline' }],
    ['egg', '.fx-egg', { '.mark-dot': 'none', '.mark-line': 'inline' }],
    ['doughnut', '.fx-doughnut', { '.mark-dot': 'inline', '.mark-line': 'none' }],
    ['winter', '.fx-hat', { '.mark-dot': 'inline', '.mark-line': 'inline' }],
  ])('puts the %s drawing in the place of the part it stands for', async (accent, drawn, parts) => {
    loadAccentStylesheet()
    const mark = await markWearing(accent, drawn)

    for (const [part, display] of Object.entries(parts)) {
      expect(getComputedStyle(mark.querySelector(part)!).display).toBe(display)
    }
  })

  it('turns the mark over on 1 April', () => {
    loadAccentStylesheet()
    act(() => applyAccent('flip'))
    const { container } = render(<Mark />)

    for (const part of container.querySelectorAll('.mark-box, .mark-line, .mark-dot')) {
      expect(getComputedStyle(part).transform).toBe('rotate(180deg)')
    }
  })

  it('takes no click', async () => {
    loadAccentStylesheet()
    for (const drawing of (await everyDrawing()).querySelectorAll('.fx')) {
      expect(getComputedStyle(drawing).pointerEvents).toBe('none')
    }
  })

  it('leaves the printout plain', async () => {
    loadAccentStylesheet({ print: true })
    const container = await everyDrawing()

    for (const drawing of container.querySelectorAll('.fx')) expect(getComputedStyle(drawing).display).toBe('none')
    for (const part of container.querySelectorAll('.mark-box, .mark-line, .mark-dot')) {
      expect(getComputedStyle(part).display).toBe('inline')
    }
  })

  it('moves for a person who allows motion, and on the sign-in screen only for a while', async () => {
    loadAccentStylesheet()
    const container = await everyDrawing()

    for (const moving of ['.fx-hat', '.fx-sparkle path', '.fx-strip-snow .fx-flake', '.fx-garland i', '.fx-sky .fx-flake', '.fx-star', '.fx-tree-light > *', '.fx-rider']) {
      expect(moves(container.querySelector(moving)!)).toBe(true)
    }
    for (const once of ['.fx-hat', '.fx-sparkle path']) {
      expect(getComputedStyle(container.querySelector(once)!).animationIterationCount).toBe('1')
    }
    for (const element of container.querySelectorAll('.fx-night, .fx-night *')) {
      expect(getComputedStyle(element).animationIterationCount).not.toContain('infinite')
    }
  })

  it.each(LOGOS)('nods the hat once more when the pointer comes over the logo of %s, and not when it leaves', async (_name, place, target) => {
    loadAccentStylesheet()
    const { hat, enter, leave } = await hatOn(place, target)
    const atRest = nods(hat)
    expect(atRest).toHaveLength(1)

    for (let pass = 0; pass < 2; pass += 1) {
      enter()
      // A browser starts the animations whose names join the list, so hover
      // adds exactly one, played once, while the one from the load stays: if
      // it left the list it would start again when the pointer goes.
      expect(nods(hat)).toHaveLength(2)
      expect(nods(hat)[0]).toBe(atRest[0])
      expect(nods(hat)[1]).not.toBe(atRest[0])
      expect(getComputedStyle(hat).animationIterationCount.split(', ')).toEqual(['1', '1'])

      leave()
      expect(nods(hat)).toEqual(atRest)
    }
  })

  it.each(LOGOS)('keeps the hat still under reduced motion when the pointer comes over the logo of %s', async (_name, place, target) => {
    loadAccentStylesheet({ reducedMotion: true })
    const { hat, enter } = await hatOn(place, target)

    enter()
    expect(moves(hat)).toBe(false)
  })

  it.each([
    ['sparkle', '.fx-sparkle'],
    ['doughnut', '.fx-icing'],
    ['egg', '.fx-egg ellipse'],
  ])('draws the %s in the blue of the bar on the white mark of a phone', async (doodle, drawn) => {
    loadAccentStylesheet()
    act(() => applyAccent(doodle))
    const { container } = render(<header className="mob-top"><Mark /></header>)
    await waitFor(() => expect(container.querySelector(drawn)).not.toBeNull())
    const fill = (selector: string) => getComputedStyle(container.querySelector(selector)!).fill

    expect(fill(drawn)).not.toBe(fill('.mark-box'))
    expect(fill(drawn)).toBe(fill('.mark-dot'))
  })

  it('stands still under reduced motion, the snow as a scatter of flakes', async () => {
    loadAccentStylesheet({ reducedMotion: true })
    const container = await everyDrawing()

    for (const element of container.querySelectorAll('.fx, .fx *')) expect(moves(element)).toBe(false)
    for (const sky of ['.fx-strip-snow', '.fx-sky']) {
      const flakes = Array.from(container.querySelectorAll(`${sky} .fx-flake`), (flake) => getComputedStyle(flake))
      for (const flake of flakes) {
        expect(flake.position).toBe('absolute')
        expect(parseFloat(flake.width)).toBeGreaterThan(0)
        expect(parseFloat(flake.height)).toBeGreaterThan(0)
        expect(flake.backgroundColor).not.toBe('rgba(0, 0, 0, 0)')
      }
      const heights = flakes.map((flake) => parseFloat(flake.top))
      expect(heights.filter((top) => top < 50).length).toBeGreaterThan(3)
      expect(heights.filter((top) => top >= 50 && top <= 100).length).toBeGreaterThan(3)
      expect(heights.every((top) => top >= 0 && top <= 100)).toBe(true)
    }
  })

  it('twinkles the lights of the tree, each in the colour of its own role mark and no two together', async () => {
    loadAccentStylesheet()
    const container = await everyDrawing()
    const lights = Array.from(container.querySelectorAll<HTMLElement>('.fx-tree-light'))
    const twinkles = lights.map((light) => getComputedStyle(light.firstElementChild!))

    for (const twinkle of twinkles) {
      // Lit from the moment the screen opens, and more than one twinkle before it rests.
      expect(parseFloat(twinkle.animationDelay)).toBeLessThan(0)
      expect(Number(twinkle.animationIterationCount)).toBeGreaterThan(1)
    }
    expect(new Set(twinkles.map((twinkle) => twinkle.animationDelay)).size).toBe(lights.length)
    for (const light of lights) {
      const glow = document.createElement('i')
      glow.style.color = 'var(--glow)'
      light.append(glow)
      expect(getComputedStyle(glow).color).toBe(getComputedStyle(light.firstElementChild!).backgroundColor)
    }
  })

  it('hangs the same garland in both themes', async () => {
    loadAccentStylesheet()
    const container = await everyDrawing()
    const root = document.documentElement
    const paint = () => [
      getComputedStyle(container.querySelector('.fx-garland path')!).stroke,
      ...Array.from(container.querySelectorAll('.fx-garland i'), (bulb) => getComputedStyle(bulb).backgroundColor),
    ]
    const dark = paint()
    const darkPage = getComputedStyle(root).getPropertyValue('--bg')
    root.dataset.theme = 'light'
    try {
      expect(getComputedStyle(root).getPropertyValue('--bg')).not.toBe(darkPage)
      expect(paint()).toEqual(dark)
    } finally {
      delete root.dataset.theme
    }
    expect(new Set(dark.slice(1)).size).toBe(4)
  })
})

describe('decorations that cannot be loaded', () => {
  afterEach(() => {
    vi.doUnmock('./art')
    vi.resetModules()
  })

  it('leave the plain interface', async () => {
    vi.resetModules()
    vi.doMock('./art', () => { throw new Error('the chunk is gone') })
    const decor = await import('.')
    const { container } = render(
      <>
        <p>interface</p>
        <svg><decor.MarkArt accent={['winter']} /></svg>
        <decor.StripDecor />
        <decor.LoginNight mark={() => null} />
        <decor.LoginCap />
        <decor.ProgressRider progress={43} />
      </>,
    )
    await act(async () => {
      await expect(import('./art')).rejects.toThrow()
      await new Promise((settled) => { setTimeout(settled, 100) })
    })

    expect(container.innerHTML).toBe('<p>interface</p><svg></svg>')
  })
})
