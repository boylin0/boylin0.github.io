import { type RefObject, useEffect, useRef, useState } from 'react'
import { useEngaged } from '@/hooks/use-engaged'
import { useInView } from '@/hooks/use-in-view'
import { useMotionPrefs } from '@/hooks/use-motion-prefs'
import { usePageVisible } from '@/hooks/use-page-visible'
import { afterLoadIdle } from '@/lib/idle'
import type { Stage } from '@/lib/scene/Stage'
import {
  createWebGLCanvas,
  isConstrainedDevice,
  releaseWebGLCanvas,
  type WebGLCanvas,
} from '@/lib/scene/webgl'
import { cn } from '@/lib/utils'
import gamePoster from './scenes/media/game-poster.webp?url'

/**
 * Isometric dioramas beside the about statements, drawn with three.js once the browser is
 * idle. Every part of a scene answers a click; without motion each rests on its first frame.
 */

type SceneFactory = (
  container: HTMLElement,
  gl: WebGLCanvas,
  readTilt: () => [number, number],
) => Promise<Stage>

/**
 * The pointer's position over the element, each axis between -1 and 1, for the camera to
 * orbit toward. Touch screens and reduced motion keep it centred.
 */
function usePointerTilt(ref: RefObject<HTMLElement | null>) {
  const tilt = useRef<[number, number]>([0, 0])
  const { still } = useMotionPrefs()

  useEffect(() => {
    const element = ref.current
    if (!element || still || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      tilt.current = [0, 0]
      return
    }
    const clamp = (value: number) => Math.max(-1, Math.min(1, value))
    const onMove = (event: PointerEvent) => {
      const box = element.getBoundingClientRect()
      tilt.current = [
        clamp((event.clientX - box.left - box.width / 2) / box.width),
        clamp((event.clientY - box.top - box.height / 2) / box.height),
      ]
    }
    const level = () => {
      tilt.current = [0, 0]
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', level)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', level)
      level()
    }
  }, [ref, still])

  return tilt
}

/**
 * One diorama: a canvas that loads its scene when the browser is idle and animates only while
 * on screen, and a button over it that sends every click, hold and key press to the scene.
 */
type VisualProps = {
  /** The story beat on screen; the scene plays it whenever it changes. */
  cue?: number
}

function DioramaVisual({
  label,
  load,
  className,
  cue,
  poster,
}: VisualProps & {
  label: string
  load: () => Promise<SceneFactory>
  className: string
  /**
   * The scene's first frame at rest, at the canvas's size and aspect ratio. A scene with a
   * poster shows it until the visitor engages with the page, and keeps it under reduced
   * motion or without WebGL.
   */
  poster?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<Stage | null>(null)
  const [ready, setReady] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [pointing, setPointing] = useState(false)
  const tilt = usePointerTilt(ref)
  const { still } = useMotionPrefs()
  const inView = useInView(ref)
  const visible = usePageVisible()
  const running = inView && visible && !still
  const runningRef = useRef(running)
  const stillRef = useRef(still)
  const loadRef = useRef(load)
  const engaged = useEngaged()
  // The scene is built the first time it comes into view, not with the page. A poster stands
  // in for it until the visitor engages, and for good when the scene would only rest.
  const [wanted, setWanted] = useState(false)
  if (inView && !wanted && (!poster || (engaged && !still))) setWanted(true)

  useEffect(() => {
    runningRef.current = running
    stillRef.current = still
    sceneRef.current?.setRunning(running, still)
  }, [running, still])

  useEffect(() => {
    const container = ref.current
    if (!container || !wanted) return
    let cancelled = false

    const cancelIdle = afterLoadIdle(() => {
      const gl = createWebGLCanvas({ alpha: true, antialias: !isConstrainedDevice() })
      if (!gl) {
        setUnavailable(true)
        return
      }
      loadRef
        .current()
        .then((create) => {
          if (cancelled) {
            releaseWebGLCanvas(gl)
            return
          }
          return create(container, gl, () => tilt.current).then((scene) => {
            if (cancelled) {
              scene.dispose()
              return
            }
            sceneRef.current = scene
            scene.setRunning(runningRef.current, stillRef.current)
            setReady(true)
          })
        })
        .catch(() => {
          releaseWebGLCanvas(gl)
          setUnavailable(true)
        })
    })

    return () => {
      cancelled = true
      cancelIdle()
      sceneRef.current?.dispose()
      sceneRef.current = null
      setReady(false)
    }
  }, [tilt, wanted])

  useEffect(() => {
    if (ready && cue !== undefined) sceneRef.current?.cue(cue)
  }, [ready, cue])

  const release = () => sceneRef.current?.setHeld(false)

  // The scenes are decorative, so without WebGL the space they would take is given back.
  if (unavailable && !poster) return null

  return (
    <div data-diorama className={cn('relative w-full', className)}>
      {/* The canvas overhangs the box above and below, so nothing that pops out is cut off. */}
      <div
        ref={ref}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-[20%] -bottom-[20%]"
      />
      {poster && !ready && (
        <img
          src={poster}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          className="pointer-events-none absolute -top-[20%] left-0 h-[140%] w-full object-contain"
        />
      )}
      {ready && !still && (
        <button
          type="button"
          aria-label={label}
          onPointerMove={(event) => {
            if (event.pointerType !== 'mouse') return
            setPointing(sceneRef.current?.hover(event.clientX, event.clientY) ?? false)
          }}
          onPointerLeave={() => {
            sceneRef.current?.unhover()
            setPointing(false)
            release()
          }}
          onPointerDown={(event) => {
            if (event.button === 0) sceneRef.current?.setHeld(true, event.clientX, event.clientY)
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onKeyDown={(event) => {
            if (!event.repeat && (event.key === ' ' || event.key === 'Enter')) {
              sceneRef.current?.setHeld(true)
            }
          }}
          onKeyUp={release}
          onBlur={release}
          onClick={(event) => {
            // A keyboard click has no position, so the scene answers with its main action.
            if (event.detail === 0) sceneRef.current?.pressDefault()
            else sceneRef.current?.press(event.clientX, event.clientY)
          }}
          className={cn(
            'absolute inset-0 rounded-(--radius)',
            pointing ? 'cursor-pointer' : 'cursor-default',
          )}
        />
      )}
    </div>
  )
}

/** A floating island built like a game level, with the avatar robot walking on it. */
export function FlashGameVisual({ cue }: VisualProps) {
  return (
    <DioramaVisual
      cue={cue}
      label="Make the robot jump"
      className="aspect-square"
      poster={gamePoster}
      load={() => import('./scenes/GameScene').then(({ GameScene }) => GameScene.create)}
    />
  )
}

/** A circuit board cut open, tracing a key press from the pin to a server. */
export function KeypressVisual({ cue }: VisualProps) {
  return (
    <DioramaVisual
      cue={cue}
      label="Press the key"
      className="aspect-[4/3]"
      load={() => import('./scenes/CircuitScene').then(({ CircuitScene }) => CircuitScene.create)}
    />
  )
}
