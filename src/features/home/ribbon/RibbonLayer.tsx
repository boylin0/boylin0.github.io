import { useEffect, useRef } from 'react'
import { useMotionPrefs } from '@/hooks/use-motion-prefs'
import { afterLoadIdle } from '@/lib/idle'
import { createWebGLCanvas, isConstrainedDevice, releaseWebGLCanvas } from '@/lib/scene/webgl'
import type { RibbonScene } from './RibbonScene'

/**
 * A cobalt tube behind the page content that grows from the about section into the apps as you
 * scroll, edge to edge. The scene sets the top and height of this layer to the band it covers.
 */
export function RibbonLayer() {
  const ref = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<RibbonScene | null>(null)
  const { still: reduced } = useMotionPrefs()
  const reducedRef = useRef(reduced)

  useEffect(() => {
    reducedRef.current = reduced
    sceneRef.current?.setFull(reduced)
  }, [reduced])

  useEffect(() => {
    const container = ref.current
    if (!container) return
    let cancelled = false
    let cancelIdle = () => {}

    const build = (target: HTMLDivElement) => () => {
      const gl = createWebGLCanvas({ alpha: true, antialias: !isConstrainedDevice() })
      if (!gl) return
      import('./RibbonScene')
        .then(({ RibbonScene }) => {
          if (cancelled) {
            releaseWebGLCanvas(gl)
            return
          }
          const color = getComputedStyle(target).getPropertyValue('--cobalt').trim()
          return RibbonScene.create(target, gl, color, reducedRef.current).then((ribbon) => {
            if (cancelled) ribbon.dispose()
            else sceneRef.current = ribbon
          })
        })
        // The ribbon is decorative; the page reads the same without it.
        .catch(() => releaseWebGLCanvas(gl))
    }

    // The ribbon starts below the first screen, so it is built only once the page is scrolled.
    const start = () => {
      window.removeEventListener('scroll', start)
      cancelIdle = afterLoadIdle(build(container))
    }
    if (window.scrollY > 0) start()
    else window.addEventListener('scroll', start, { passive: true })

    return () => {
      cancelled = true
      window.removeEventListener('scroll', start)
      cancelIdle()
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [])

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-0"
    />
  )
}
