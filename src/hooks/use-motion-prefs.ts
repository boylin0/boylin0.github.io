import { useReducedMotion } from 'motion/react'
import { useSyncExternalStore } from 'react'

type MotionPrefs = {
  /** The operating system asks for reduced motion, so nothing should move on its own. */
  still: boolean
}

export function useMotionPrefs(): MotionPrefs {
  return { still: useReducedMotion() ?? false }
}

let heroPlaying = false
const heroListeners = new Set<() => void>()

/**
 * Records whether the hero animation is playing. Decorative motion elsewhere runs only while
 * it plays, so the hero's pause button stops all of it.
 */
export function setHeroPlaying(playing: boolean) {
  if (playing === heroPlaying) return
  heroPlaying = playing
  for (const listener of heroListeners) listener()
}

function subscribeHeroPlaying(onChange: () => void) {
  heroListeners.add(onChange)
  return () => heroListeners.delete(onChange)
}

/** True while the hero animation is playing. */
export function useHeroPlaying(): boolean {
  return useSyncExternalStore(
    subscribeHeroPlaying,
    () => heroPlaying,
    () => false,
  )
}
