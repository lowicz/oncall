import { useMemo, useSyncExternalStore } from 'react'
import type { Accent } from './api'
import { readStored, writeStored } from './theme'

/**
 * The opt-in seasonal accent. The API lists what today carries (`winter`,
 * the day's doodle) and nothing at all unless the deployment set
 * ONCALL_ACCENT. A screen that may wear it writes that list to `data-accent`
 * on <html> (`useAccentHost`), the one attribute the accent stylesheet and
 * the decorated components read, as `data-theme` is for the palette. A
 * person can turn the decorations off for their own browser.
 */
export type AccentPreference = 'on' | 'off'

export const ACCENT_STORAGE_KEY = 'oncall-accent'

const NONE: Accent[] = []
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notify() {
  for (const listener of listeners) listener()
}

export function readAccentPreference(): AccentPreference {
  return readStored(ACCENT_STORAGE_KEY) === 'off' ? 'off' : 'on'
}

export function setAccentPreference(preference: AccentPreference) {
  writeStored(ACCENT_STORAGE_KEY, preference)
  notify()
}

export function useAccentPreference(): [AccentPreference, (preference: AccentPreference) => void] {
  return [useSyncExternalStore(subscribe, readAccentPreference), setAccentPreference]
}

const worn = () => document.documentElement.dataset.accent ?? ''

/** Writes what the current screen wears to <html>, as the space-separated
 *  list CSS matches with `~=`; an empty list wears nothing. */
export function applyAccent(list: string) {
  const root = document.documentElement
  if (list) root.dataset.accent = list
  else delete root.dataset.accent
  notify()
}

/** What the current screen wears right now; empty on every screen of a
 *  deployment that did not opt in. */
export function useAccent(): Accent[] {
  const list = useSyncExternalStore(subscribe, worn)
  return useMemo(() => (list ? (list.split(' ') as Accent[]) : NONE), [list])
}
