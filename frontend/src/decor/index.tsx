import { ComponentType, ReactNode, Suspense, lazy } from 'react'

/**
 * Where the seasonal accent (`src/accent.ts`) is drawn. The drawings and
 * their stylesheet are one chunk (`./art`) that only a deployment with
 * ONCALL_ACCENT ever downloads; each of these mounts one drawing and renders
 * nothing until the chunk has arrived, or for good if it cannot be loaded.
 * A screen mounts them only while `useAccent()` names the accent they belong
 * to. The chunk imports nothing of the application, so it never reshapes the
 * bundles everybody downloads: what a drawing needs from there, its caller
 * hands in.
 */

// A function of its own on purpose: the production build wraps the import,
// with every `.then` chained straight onto it, in the loader of the chunk's
// stylesheet, so a handler written there would miss a stylesheet that fails.
const loadArt = () => import('./art')

function deferred<P extends object>(pick: (art: typeof import('./art')) => ComponentType<P>) {
  const Art = lazy<ComponentType<P>>(() => loadArt().then(
    (art) => ({ default: pick(art) }),
    () => ({ default: () => null }),
  ))
  return function Deferred(props: P): ReactNode {
    return <Suspense fallback={null}><Art {...props} /></Suspense>
  }
}

/** The hat and the day's doodle, inside the logo mark's own <svg>. */
export const MarkArt = deferred((art) => art.MarkArt)
/** Snow inside the "Teraz" strip and the garland of lights under it. */
export const StripDecor = deferred((art) => art.StripDecor)
/** The winter night behind the sign-in form: stars, snow, and a tree built
 *  from the role marks its `mark` draws. */
export const LoginNight = deferred((art) => art.LoginNight)
/** The snow lying on the sign-in card. */
export const LoginCap = deferred((art) => art.LoginCap)
/** The sleigh riding the leading edge of the generator's progress bar. */
export const ProgressRider = deferred((art) => art.ProgressRider)
