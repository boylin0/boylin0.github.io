/** Runs `callback` once the page has loaded and the main thread is idle; returns a cancel function. */
export function afterLoadIdle(callback: () => void): () => void {
  let cancelIdle = () => {}
  const start = () => {
    cancelIdle = whenIdle(callback)
  }
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
  return () => {
    window.removeEventListener('load', start)
    cancelIdle()
  }
}

function whenIdle(callback: () => void): () => void {
  // Safari does not implement requestIdleCallback.
  const requestIdle = window.requestIdleCallback as Window['requestIdleCallback'] | undefined
  if (requestIdle) {
    const id = requestIdle(callback, { timeout: 2000 })
    return () => window.cancelIdleCallback(id)
  }
  const id = window.setTimeout(callback, 300)
  return () => window.clearTimeout(id)
}
