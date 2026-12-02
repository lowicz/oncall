import { useEffect } from 'react'
import { applyAccent, useAccentPreference } from '../accent'
import { usePublicConfig } from './usePublicConfig'

/** Whether this session has a decoration to wear today, which is when the
 *  personal switch has something to switch. `allowed` as in `useAccentHost`. */
export function useAccentOffered(allowed: boolean) {
  const offered = usePublicConfig().data?.accent ?? []
  return allowed && offered.length > 0
}

/**
 * Lets the screen that calls it wear today's accent: the sign-in screen and
 * the shell of a signed-in person. `allowed` is false for a share-link
 * session, whose visitor is outside the team. Leaving the screen takes the
 * accent off, so the screens that never call this stay plain.
 */
export function useAccentHost(allowed = true) {
  const offered = usePublicConfig().data?.accent
  const [preference] = useAccentPreference()
  const list = allowed && preference === 'on' && offered ? offered.join(' ') : ''
  useEffect(() => {
    applyAccent(list)
    return () => applyAccent('')
  }, [list])
}
