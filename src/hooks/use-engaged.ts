import { useSyncExternalStore } from 'react'

/** Events that show a person is using the page, as opposed to a tool loading it. */
const ENGAGE_EVENTS = ['scroll', 'wheel', 'pointerdown', 'pointermove', 'keydown', 'touchstart']

let engaged = false
const engageListeners = new Set<() => void>()

function engage() {
  engaged = true
  for (const type of ENGAGE_EVENTS) window.removeEventListener(type, engage)
  for (const listener of engageListeners) listener()
}

function subscribeEngaged(onChange: () => void) {
  if (!engaged && engageListeners.size === 0) {
    for (const type of ENGAGE_EVENTS) window.addEventListener(type, engage, { passive: true })
  }
  engageListeners.add(onChange)
  return () => engageListeners.delete(onChange)
}

/** True once the visitor has scrolled, touched, pressed a key or moved the pointer. */
export function useEngaged(): boolean {
  return useSyncExternalStore(
    subscribeEngaged,
    () => engaged,
    () => false,
  )
}
