import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { loadRealMediaQuery, loadRealStylesheet, SAFE_AREA_INSET, tokenColor } from './test/stylesheet'
import { Tabs } from './ui/Tabs'

describe('shared interaction styles', () => {
  it('never cuts the time on the "Teraz" strip, giving it a row of its own instead', () => {
    loadRealStylesheet()
    const { container } = render(<div className="now-slot"><span className="now-until">do pon 00:00 · 2 h 1 min</span></div>)
    const until = getComputedStyle(container.querySelector('.now-until')!)
    expect(until.textOverflow).not.toBe('ellipsis')
    expect(until.flexShrink).toBe('0')
    expect(getComputedStyle(container.querySelector('.now-slot')!).flexWrap).toBe('wrap')
  })

  it('raises toasts on a phone above the bottom tabs, within the thumb\'s reach', () => {
    loadRealMediaQuery('(max-width: 900px)')
    const { container } = render(<><div className="toasts" /><nav className="tabs-bottom" /></>)
    const toasts = getComputedStyle(container.querySelector('.toasts')!)
    expect(toasts.top).toBe('auto')
    expect(toasts.bottom).toBe(`${72 + SAFE_AREA_INSET}px`)
  })

  it('keeps a screen\'s main action above the bottom tabs and the inbox on one row on a phone', () => {
    loadRealMediaQuery('(max-width: 900px)')
    const { container } = render(<><button className="thumb-action" /><div className="seg seg-wrap seg-inbox"><button /></div></>)
    const action = getComputedStyle(container.querySelector('.thumb-action')!)
    expect([action.position, action.bottom]).toEqual(['fixed', `${80 + SAFE_AREA_INSET}px`])
    const seg = getComputedStyle(container.querySelector('.seg-inbox')!)
    expect([seg.display, seg.gridAutoFlow]).toEqual(['grid', 'column'])
    // A label too long for its share of the row wraps inside its button.
    const button = getComputedStyle(container.querySelector('.seg-inbox button')!)
    expect(button.whiteSpace).toBe('normal')
    // Its count may drop under the label: glued to the last word, it made
    // the row wider than a 360 px screen and pushed the page past its gutter.
    // A grid item, so its inline-flex computes to flex.
    expect([button.display, button.flexWrap]).toEqual(['flex', 'wrap'])
  })

  it('lets any other wrapping choice flow onto further rows on a phone', () => {
    loadRealMediaQuery('(max-width: 900px)')
    const { container } = render(<div className="seg seg-wrap" />)
    const seg = getComputedStyle(container.querySelector('.seg-wrap')!)
    expect([seg.display, seg.flexWrap]).toEqual(['inline-flex', 'wrap'])
  })

  it('keeps the matrix panel as wide as its days, never wider than the page', () => {
    loadRealStylesheet()
    const { container } = render(<div className="mx panel" />)
    const mx = getComputedStyle(container.querySelector('.mx')!)
    expect([mx.width, mx.maxWidth]).toEqual(['fit-content', '100%'])
  })

  it('puts the unsaved note of a panel on a row of its own above the buttons', () => {
    loadRealStylesheet()
    const { container } = render(<div className="panel-foot"><span className="panel-foot-note" /></div>)
    const note = getComputedStyle(container.querySelector('.panel-foot-note')!)
    expect([note.flexBasis, note.order]).toEqual(['100%', '-1'])
  })

  it('gives a stated reason not to send a row of its own over the footer buttons', () => {
    loadRealStylesheet()
    const { container } = render(<div className="panel-foot"><output className="foot-status">Wybierz dyżur.</output></div>)
    expect(getComputedStyle(container.querySelector('.foot-status')!).flexBasis).toBe('100%')
  })

  it('puts a list row\'s actions under its text on a phone', () => {
    loadRealMediaQuery('(max-width: 900px)')
    const { container } = render(<div className="list-row"><div className="list-main" /><div className="list-aside" /></div>)
    expect(getComputedStyle(container.querySelector('.list-row')!).gridTemplateColumns).toBe('minmax(0px, 1fr)')
    expect(getComputedStyle(container.querySelector('.list-aside')!).justifyContent).toBe('flex-start')
  })

  it('keeps a panel\'s close button on the first line of a long title', () => {
    loadRealStylesheet()
    const { container } = render(<div className="panel-head"><div className="panel-heading" /><button className="panel-close" /></div>)
    expect(getComputedStyle(container.querySelector('.panel-head')!).flexWrap).not.toBe('wrap')
    const heading = getComputedStyle(container.querySelector('.panel-heading')!)
    expect(heading.flexWrap).toBe('wrap')
    expect(heading.minWidth).toBe('0px')
  })

  it('gives every button a 44 px coarse-pointer target', () => {
    loadRealMediaQuery('(pointer: coarse)')
    const { container } = render(
      <>
        <button type="button" className="btn btn-sm">Zapisz</button>
        <button type="button" className="ib ib-sm">X</button>
        <div className="seg seg-sm"><button type="button">Miesiąc</button></div>
        <span className="filter-chip">Jan<button type="button">×</button></span>
      </>,
    )
    const [button, icon, segment, chip] = Array.from(container.querySelectorAll('button'))
    expect(getComputedStyle(button).minHeight).toBe('44px')
    expect([getComputedStyle(icon).minWidth, getComputedStyle(icon).minHeight]).toEqual(['44px', '44px'])
    expect(getComputedStyle(segment).minHeight).toBe('44px')
    expect([getComputedStyle(chip).minWidth, getComputedStyle(chip).minHeight]).toEqual(['44px', '44px'])
  })

  it('stops motion without hiding loading indicators', () => {
    loadRealMediaQuery('(prefers-reduced-motion: reduce)')
    const { container } = render(
      <>
        <span className="spinner" />
        <span className="sk" />
        <div className="toast"><span className="toast-countdown" /></div>
        <div className="progress"><i /></div>
      </>,
    )
    const spinner = container.querySelector('.spinner')!
    const skeleton = container.querySelector('.sk')!
    expect(getComputedStyle(spinner).animationName).toBe('none')
    expect(getComputedStyle(skeleton).animationName).toBe('none')
    expect(getComputedStyle(container.querySelector('.toast-countdown')!).animationName).toBe('none')
    expect(getComputedStyle(spinner).display).toBe('inline-block')
    expect(getComputedStyle(skeleton).display).toBe('block')
    for (const moving of [container.querySelector('.toast')!, container.querySelector('.progress i')!]) {
      expect(getComputedStyle(moving).transition).toBe('none')
    }
  })

  it('underlines the selected tab', () => {
    loadRealStylesheet()
    render(<Tabs value="rotation" onChange={() => {}} label="Widok" items={[{ value: 'rotation', label: 'Rotacja' }, { value: 'people', label: 'Osoby' }]} />)
    const width = (name: string) => getComputedStyle(screen.getByRole('tab', { name })).borderBottomWidth
    expect(screen.getByRole('tab', { name: 'Rotacja' })).toHaveAttribute('aria-selected', 'true')
    // The 1.5 px hairline of an unselected tab snaps to one device pixel.
    expect([width('Rotacja'), width('Osoby')]).toEqual(['2px', '1px'])
  })

  it('keeps the names of the rail links in the tree when the rail collapses to icons', () => {
    loadRealMediaQuery('(min-width: 901px) and (max-width: 1100px)')
    const { container } = render(<a className="nav-link"><span className="nav-label">Grafik</span><span className="nav-cnt">3</span></a>)
    const label = getComputedStyle(container.querySelector('.nav-label')!)
    // Clipped to nothing rather than `display: none`, which would unname the link;
    // absolute positioning makes the inline label a block.
    expect([label.display, label.position, label.width, label.overflow]).toEqual(['block', 'absolute', '1px', 'hidden'])
    expect(getComputedStyle(container.querySelector('.nav-cnt')!).display).not.toBe('none')
  })

  it('draws the focus ring on an action fill in that fill\'s ink', () => {
    loadRealStylesheet()
    const { container } = render(<><div className="now" /><header className="mob-top" /><div className="seg"><button className="on" /></div></>)
    const focus = (selector: string) => getComputedStyle(container.querySelector(selector)!).getPropertyValue('--focus')
    const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name)
    expect([focus('.now'), focus('.mob-top')]).toEqual([token('--band-ink'), token('--band-ink')])
    // The chosen segment draws it inside the fill, off the edge a light page would swallow.
    const chosen = container.querySelector<HTMLElement>('.seg .on')!
    chosen.focus()
    expect([focus('.seg .on'), getComputedStyle(chosen).outlineOffset]).toEqual([token('--act-ink'), '-4px'])
  })

  it('draws state text with the readable text tokens', () => {
    loadRealStylesheet()
    const { container } = render(
      <>
        <div className="box box-bad"><b>Konflikt</b></div>
        <div className="box box-warn"><b>Brak dyżurów</b></div>
        <span className="tag tag-bad">brak</span>
        <span className="rank-fact-bad">kolizja</span>
        <button type="button" className="btn btn-bad">Usuń</button>
        <span className="role-r role-r-s">SECONDARY</span>
        <button type="button" className="avail-day avail-day-na">7</button>
        <button type="button" className="now-search">Szukaj</button>
        <span className="tag tag-late">powiązana z SECONDARY</span>
        <button type="button" className="tab">Rotacja</button>
      </>,
    )
    const style = (selector: string) => getComputedStyle(container.querySelector(selector)!)
    for (const selector of ['.box-bad > b', '.tag-bad', '.rank-fact-bad', '.btn-bad']) {
      expect(style(selector).color).toBe(tokenColor('--bad-text'))
    }
    expect(style('.box-warn > b').color).toBe(tokenColor('--warn-text'))
    expect(style('.role-r-s').color).toBe(tokenColor('--sec-text'))
    expect(style('.avail-day-na').color).toBe(tokenColor('--fg'))
    expect(style('.now-search').backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(style('.tag-late').color).toBe(tokenColor('--late-text'))
    // A tab is as tall as the other small controls; a coarse pointer raises every button to 44 px.
    expect(style('.tab').minHeight).toBe('32px')
  })

  it('sizes the label column of the swap sheet to its longest word, the same in every row', () => {
    loadRealStylesheet()
    const { container } = render(<div className="roles roles-text"><div className="role-row" /></div>)
    expect(getComputedStyle(container.querySelector('.roles')!).gridTemplateColumns).toBe('max-content minmax(0px, 1fr) auto')
    expect(getComputedStyle(container.querySelector('.role-row')!).gridTemplateColumns).toBe('subgrid')
  })

  it('reveals the skip link when it receives keyboard focus', () => {
    loadRealStylesheet()
    const { container } = render(<a className="sr-only skip-link" href="#tresc">Przejdź do treści</a>)
    const link = container.querySelector('a')!
    expect(getComputedStyle(link).position).toBe('absolute')
    link.focus()
    expect(getComputedStyle(link).position).toBe('fixed')
    expect(getComputedStyle(link).width).toBe('auto')
  })

  it('applies reusable layout modifiers instead of component inline styles', () => {
    loadRealStylesheet()
    const { container } = render(
      <>
        <div className="row row-between row-nowrap" />
        <div className="frow frow-end" />
        <a className="list-row-link" href="/">Link</a>
      </>,
    )
    const row = container.querySelector('.row')!
    expect(getComputedStyle(row).justifyContent).toBe('space-between')
    expect(getComputedStyle(row).flexWrap).toBe('nowrap')
    expect(getComputedStyle(container.querySelector('.frow')!).alignItems).toBe('end')
    expect(getComputedStyle(container.querySelector('a')!).textDecoration).toBe('none')
  })

  it('narrows role marks under compact density only inside the matrix', () => {
    loadRealStylesheet()
    document.documentElement.dataset.density = 'compact'
    const { container } = render(
      <>
        <table className="m"><tbody><tr><td><span className="rm">P</span></td></tr></tbody></table>
        <span className="rm">S</span>
      </>,
    )
    const [inMatrix, outside] = Array.from(container.querySelectorAll('.rm'))
    expect(getComputedStyle(inMatrix).width).toBe('auto')
    expect(getComputedStyle(outside).width).toBe('32px')
    delete document.documentElement.dataset.density
  })

  it('closes leave with a strip wherever it is drawn and keeps both rings on a colliding today', () => {
    loadRealStylesheet()
    const { container } = render(
      <>
        <span className="am am-ur">U</span>
        <button className="avail-day avail-day-ur">7</button>
        <button className="avail-day avail-day-today avail-day-conflict">10</button>
        <button className="avail-day avail-day-ur avail-day-today">2</button>
        <table className="m"><tbody><tr>
          <td className="lv"><button className="cell"><span className="am am-ur">U</span></button></td>
          <td className="lv td"><button className="cell" /></td>
          <td><button className="cell" /></td>
        </tr></tbody></table>
      </>,
    )
    const style = (selector: string) => getComputedStyle(container.querySelector(selector)!)
    const gold = tokenColor('--ur')
    const strip = `linear-gradient(${gold}, ${gold})`
    const wash = tokenColor('--ur-wash')
    // A mark and a calendar day: the letter in the leave colour on its fill, closed by 2 px of that colour.
    for (const selector of ['.am-ur', '.avail-day-ur']) {
      expect([style(selector).color, style(selector).backgroundImage, style(selector).backgroundSize]).toEqual([gold, `${strip}, none`, '100% 2px, auto'])
    }
    // The band in the matrix: the wash and the strip on the cell, square so the run joins, the letter unboxed.
    const band = style('td.lv:not(.td) .cell')
    expect([band.backgroundImage, band.backgroundSize, band.borderRadius]).toEqual([`${strip}, linear-gradient(${wash}, ${wash})`, '100% 2px, auto', '0px'])
    expect(style('td.lv .am-ur').backgroundImage).toBe('none')
    // Today's wash wins in its column: the strip alone crosses it.
    expect(style('td.lv.td .cell').backgroundImage).toBe(strip)
    expect(style('td:not(.lv) .cell').backgroundImage).toBe('none')
    // Today's 2 px inset ring paints over the edge: the strip lies inside it, not under it.
    expect(style('.avail-day-ur.avail-day-today').backgroundPosition).toBe('50% calc(100% - 2px), 0px 0px')
    expect(style('.avail-day-today.avail-day-ur').boxShadow).toBe(`${tokenColor('--sig-line')} 0px 0px 0px 2px inset`)
    // A day that is today and in collision keeps the today ring inside the collision ring.
    expect(style('.avail-day-today.avail-day-conflict').boxShadow)
      .toBe(`${tokenColor('--sig-line')} 0px 0px 0px 2px inset, ${tokenColor('--warn')} 0px 0px 0px 2px`)
  })
})
