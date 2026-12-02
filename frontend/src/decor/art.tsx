import { CSSProperties, Fragment, ReactNode } from 'react'
import type { Accent, AssignmentRole } from '../api'
import './decor.css'

/**
 * The drawings of the seasonal accent. All of it is decoration: hidden from
 * assistive technology, never in the way of a pointer, styled only on a
 * screen (`decor.css`), and still unless the person allows motion.
 */

/** The same pseudo-random sequence on every load, so the snow does not jump
 *  when a screen renders again and a rendering can be compared with the last. */
function sequence(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const vars = (values: Record<`--${string}`, string>) => values as CSSProperties

function flakes(count: number, seed: number, size: [number, number], seconds: [number, number]) {
  const next = sequence(seed)
  const between = ([low, high]: [number, number]) => low + next() * (high - low)
  return Array.from({ length: count }, (_, index) => {
    const fall = between(seconds)
    const fallen = next()
    return (
      <i
        key={index}
        className="fx-flake"
        style={vars({
          '--x': `${(next() * 100).toFixed(2)}%`,
          '--y': `${(fallen * 100).toFixed(2)}%`,
          '--s': `${between(size).toFixed(1)}px`,
          '--o': between([0.4, 0.8]).toFixed(2),
          '--d': `${fall.toFixed(2)}s`,
          '--dl': `-${(fallen * fall).toFixed(2)}s`,
          '--sd': `${between([2.2, 4.8]).toFixed(2)}s`,
          '--sw': `${between([3, 12]).toFixed(1)}px`,
        })}
      />
    )
  })
}

function stars(count: number, seed: number) {
  const next = sequence(seed)
  return Array.from({ length: count }, (_, index) => (
    <i
      key={index}
      className="fx-star"
      style={vars({
        '--x': `${(next() * 100).toFixed(1)}%`,
        '--y': `${(next() * 58).toFixed(1)}%`,
        '--s': `${(1.4 + next() * 1.8).toFixed(1)}px`,
        '--o': (0.55 + next() * 0.4).toFixed(2),
        '--d': `${(2.4 + next() * 3).toFixed(1)}s`,
        '--dl': `-${(next() * 4).toFixed(1)}s`,
      })}
    />
  ))
}

const HAT = (
  <g className="fx fx-hat">
    <path className="fx-hat-body" d="M4 8C6 -8 22 -18 36 -12C44 -8.5 50 -4 54 2C47 0 41 -1 36 0Z" />
    <rect className="fx-hat-trim" x="-4" y="-4.5" width="43" height="9" rx="4.5" transform="translate(3 9) rotate(-13.24)" />
    <circle className="fx-hat-trim" cx="54" cy="3" r="5.5" />
  </g>
)

/** What each accent adds to the logo mark. A doodle that stands in for the
 *  ring or the dot has that part hidden by `decor.css`; `flip` is the
 *  stylesheet turning the mark over and draws nothing of its own. */
const MARK_ART: Record<Accent, ReactNode> = {
  winter: HAT,
  sparkle: (
    <g className="fx fx-sparkle">
      <path d="M46.14 6.5C46.9 13.6 50.4 17.1 57.5 17.86 50.4 18.6 46.9 22.1 46.14 29.2 45.4 22.1 41.9 18.6 34.8 17.86 41.9 17.1 45.4 13.6 46.14 6.5Z" />
      <circle cx="57" cy="7.5" r="1.8" />
      <circle cx="35.5" cy="8.5" r="1.3" />
    </g>
  ),
  doughnut: (
    <g className="fx fx-doughnut">
      <circle className="fx-dough" cx="30" cy="35" r="19.5" />
      <path className="fx-icing" d="M11.6 31.5C13 20.5 21 14.5 30 14.5s17 6 18.4 17c-3 2.6-5.2-1-8.2 1.4-3 2.4-5.4-1.2-8.6 1.2-3.2 2.4-5.6-1.6-8.8.6-3.4 2.3-6.8.2-11.2-3.2Z" />
      <path className="fx-sprinkles" d="M22 22.5l2.5 1.5M31 19.5l-.5 3M38 24l-2.4 1.6M27 27l2.6-.6" />
    </g>
  ),
  heart: (
    <path className="fx fx-heart" d="M46.2 27.5c-9-5.6-10.6-10.8-8.6-14.2 1.8-3 6.2-3 8.6.4 2.4-3.4 6.8-3.4 8.6-.4 2 3.4.4 8.6-8.6 14.2Z" />
  ),
  egg: (
    <g className="fx fx-egg">
      <ellipse cx="46.14" cy="17.2" rx="6.4" ry="8.2" />
      <path className="fx-egg-a" d="M40.4 14.2c2 1.6 3.6-1.4 5.7 0s3.7-1.6 5.8 0" />
      <path className="fx-egg-b" d="M40.2 19.6c2 1.6 3.8-1.4 5.9 0s3.9-1.6 6 0" />
    </g>
  ),
  flip: null,
}

export function MarkArt({ accent }: { accent: Accent[] }) {
  return accent.map((name) => <Fragment key={name}>{MARK_ART[name]}</Fragment>)
}

const STRIP_SNOW = flakes(34, 6, [2, 4.2], [4.5, 8])
const BULBS = Array.from({ length: 24 }, (_, index) => index)
/** One shallow scallop of wire per bulb, in a box as many units wide as
 *  there are bulbs and stretched to the strip's width. */
const WIRE = ['M0 1', ...BULBS.map((index) => `Q${index + 0.5} 15 ${index + 1} 1`)].join('')

export function StripDecor() {
  return (
    <>
      <div className="fx fx-strip-snow" aria-hidden="true">{STRIP_SNOW}</div>
      <div className="fx fx-garland" aria-hidden="true">
        <svg viewBox={`0 0 ${BULBS.length} 24`} preserveAspectRatio="none" focusable="false"><path d={WIRE} /></svg>
        {BULBS.map((index) => <i key={index} />)}
      </div>
    </>
  )
}

const NIGHT_STARS = stars(26, 9)
const NIGHT_SNOW = flakes(30, 19, [2, 4.5], [8, 12])
const TREE_STAR = 'M5 .6 6.12 3.76 9.47 3.85 6.81 5.89 7.76 9.1 5 7.2 2.24 9.1 3.19 5.89 .53 3.85 3.88 3.76Z'
/** What a light glows in when it twinkles: the fill of the role mark it is. */
const GLOW: Record<AssignmentRole, string> = { primary: 'var(--p-fill)', secondary: 'var(--sec-fill)', late_shift: 'var(--late-fill)' }
/** The tree, row by row, in the role marks of the schedule. Every light
 *  twinkles in the same slow cycle but is this many seconds into it when the
 *  screen opens, so they twinkle out of step; that number also names the light. */
const TREE: Array<Array<[AssignmentRole, number]>> = [
  [['primary', 0.2]],
  [['secondary', 1.9], ['primary', 0.9]],
  [['late_shift', 2.6], ['secondary', 0.4], ['primary', 1.5]],
  [['primary', 2.2], ['late_shift', 1.1], ['secondary', 3], ['primary', 0.6]],
  [['secondary', 1.3], ['primary', 2.8], ['secondary', 0.1], ['late_shift', 2], ['primary', 1.7]],
]

/** `mark` draws one role mark of the schedule, the tree's only ornament. */
export function LoginNight({ mark }: Readonly<{ mark: (role: AssignmentRole) => ReactNode }>) {
  return (
    <div className="fx fx-night" aria-hidden="true">
      <div className="fx-sky">{NIGHT_STARS}{NIGHT_SNOW}</div>
      <div className="fx-tree">
        <svg className="fx-tree-top" viewBox="0 0 10 10" focusable="false"><path d={TREE_STAR} /></svg>
        {TREE.map((row) => (
          <div key={row.length} className="fx-tree-row">
            {row.map(([role, phase]) => (
              <span key={phase} className="fx-tree-light" style={vars({ '--dl': `-${phase}s`, '--glow': GLOW[role] })}>
                {mark(role)}
              </span>
            ))}
          </div>
        ))}
        <span className="fx-tree-trunk" />
      </div>
    </div>
  )
}

/** A drift of snow lying on the card's top edge: uneven on top, rounded at the ends. */
const CAP = 'M0 16C0 12 2 7.2 7 7.2 Q31 5.6 54.9 8.1 Q74.7 4.3 94.5 7.8 Q114.9 4.9 135.4 7 Q152.6 .7 169.7 6.6 Q190.5 5.3 211.3 7.3 Q237.9 5.5 264.5 6.9 Q292.1 1.6 319.7 7.1 Q333.4 4.2 347 7.2C352 7.2 354 12 354 16Z'

export function LoginCap() {
  return (
    <svg className="fx fx-cap" viewBox="0 0 354 16" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d={CAP} />
    </svg>
  )
}

/** `progress` is the bar's own 0-100; the sleigh keeps just ahead of it and
 *  stops at the end of the track. */
export function ProgressRider({ progress }: Readonly<{ progress: number }>) {
  return (
    <div className="fx fx-ride" aria-hidden="true" style={vars({ '--p': String(progress) })}>
      <svg className="fx-rider" viewBox="0 0 46 24" focusable="false">
        <g>
          <path className="fx-line" d="M3 21.5h16.5c3 0 4.5-1.6 4.5-4.2" />
          <path className="fx-sleigh" d="M5 17.5V11c0-.8.6-1.4 1.4-1.4H8v4.2c0 .8.6 1.4 1.4 1.4h9.2c1.2 0 2-.9 2-2v-1h1.6v2.6c0 1.5-1.2 2.7-2.7 2.7z" />
          <path className="fx-line" d="M8 17.5v4M17 17.5v4" />
          <circle className="fx-driver" cx="13" cy="10.6" r="3.7" />
          <path className="fx-line" d="M13 6.9V5.4M23 13.2l7-.6" />
          <ellipse className="fx-deer" cx="34.5" cy="13.4" rx="4.7" ry="2.9" />
          <path className="fx-deer-neck" d="M38 12.2l2.3-2.8" />
          <circle className="fx-deer" cx="40.8" cy="9" r="2.1" />
          <path className="fx-line fx-line-thin" d="M40.5 7.2 39.7 4.2M40.5 7.2l1.9-2.3M40 5.6l-1.4-.5M31.6 15.6l-.9 5.9M33.9 16.2v5.3M36.4 16.2v5.3M38 15.6l.9 5.9M30 12.4l-1.3-.9" />
          <circle className="fx-sleigh" cx="43.1" cy="9.5" r="1.2" />
        </g>
      </svg>
    </div>
  )
}
