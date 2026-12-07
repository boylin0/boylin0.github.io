import { useEffect, useRef, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { Reveal, RevealBox } from '@/components/Reveal'
import { useInView } from '@/hooks/use-in-view'
import { setHeroPlaying, useMotionPrefs } from '@/hooks/use-motion-prefs'
import { usePageVisible } from '@/hooks/use-page-visible'
import { afterLoadIdle } from '@/lib/idle'
import { createWebGLCanvas, isConstrainedDevice, releaseWebGLCanvas } from '@/lib/scene/webgl'
import { HERO_STAGE_ID } from '@/lib/sections'
import { GITHUB_PROFILE_URL } from '@/lib/site'
import { cn } from '@/lib/utils'
import type { DiveScene } from './dive/DiveScene'

/** Public records behind the claims under the headline. */
const PROOF = {
  sony: 'https://hackerone.com/boylin0',
  dcard: 'https://www.dcard.tw/hacker',
  hitcon: 'https://zeroday.hitcon.org/leaderboard/history/2017/07',
  securityPlus: 'https://www.credly.com/users/boylin0/badges/credly',
}

const proofLink =
  'text-ink decoration-line hover:decoration-ink rounded underline underline-offset-4 transition-colors'

export function HeroStage() {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<DiveScene | null>(null)
  const { still } = useMotionPrefs()
  const inView = useInView(stageRef)
  const pageVisible = usePageVisible()
  const [status, setStatus] = useState<'loading' | 'ready' | 'unsupported'>('loading')
  const [paused, setPaused] = useState(false)
  const running = !still && !paused && inView && pageVisible && status === 'ready'

  useEffect(() => {
    setHeroPlaying(running)
    return () => setHeroPlaying(false)
  }, [running])

  useEffect(() => {
    const stage = stageRef.current
    const container = canvasRef.current
    if (!stage || !container) return
    let cancelled = false
    const cancelIdle = afterLoadIdle(() => {
      const gl = createWebGLCanvas({
        antialias: !isConstrainedDevice(),
        powerPreference: 'high-performance',
      })
      if (!gl) {
        setStatus('unsupported')
        return
      }
      import('./dive/DiveScene')
        .then(({ DiveScene }) => {
          if (cancelled) {
            releaseWebGLCanvas(gl)
            return
          }
          return DiveScene.create(container, gl).then((scene) => {
            if (cancelled) scene.dispose()
            else {
              sceneRef.current = scene
              setStatus('ready')
            }
          })
        })
        .catch(() => {
          releaseWebGLCanvas(gl)
          if (!cancelled) setStatus('unsupported')
        })
    })

    return () => {
      cancelled = true
      cancelIdle()
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [])

  useEffect(() => {
    sceneRef.current?.setRunning(running)
  }, [running])

  return (
    <section
      id={HERO_STAGE_ID}
      ref={stageRef}
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-[clamp(560px,100svh,1080px)] flex-col justify-end overflow-hidden"
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div
          ref={canvasRef}
          className={cn(
            'absolute inset-0 transition-opacity duration-700',
            status === 'ready' ? 'opacity-100' : 'opacity-0',
          )}
        />
        <div className="from-bg via-bg/80 pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-linear-to-t to-transparent md:h-[50%]" />
      </div>

      {status === 'ready' && !still && (
        <button
          type="button"
          aria-label={paused ? 'Play animation' : 'Pause animation'}
          title={paused ? 'Play animation' : 'Pause animation'}
          onClick={() => setPaused((p) => !p)}
          className="bg-night/80 hover:bg-ink hover:text-bg absolute top-[clamp(5.5rem,12vh,7.5rem)] right-(--gutter-right) inline-flex size-11 items-center justify-center rounded-[10px] backdrop-blur-md transition-colors active:translate-y-px"
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 fill-current">
            {paused ? <path d="M4 2.5v11l9-5.5z" /> : <path d="M3.5 2h3v12h-3zM9.5 2h3v12h-3z" />}
          </svg>
        </button>
      )}

      <div className="pointer-events-none pr-(--gutter-right) pb-[clamp(2.5rem,7vh,5rem)] pl-(--gutter-left)">
        <div className="w-fit max-w-full">
          <div className="flex flex-wrap items-end gap-x-[clamp(1rem,2.4vw,2.25rem)] gap-y-4">
            <div className="reveal-pop">
              <Avatar className="@container size-[clamp(4rem,1.5rem_+_7vw,8.75rem)]" size={140} />
            </div>
            <h1 id="hero-title" className="font-semibold">
              <span className="text-muted block text-[clamp(1.5rem,1rem_+_1.4vw,2.25rem)] leading-none tracking-[-0.02em]">
                <Reveal variant="rise">Hi, I&apos;m</Reveal>
              </span>{' '}
              <span className="block text-[clamp(4rem,2rem_+_9vw,11rem)] leading-[0.9] tracking-[-0.05em]">
                <Reveal variant="chars" delay={150}>
                  boylin0.
                </Reveal>
              </span>
            </h1>
          </div>
          <p className="mt-[clamp(1.25rem,3vw,2.5rem)] text-[clamp(1.5rem,1rem_+_1.4vw,2.25rem)] leading-[1.05] font-semibold tracking-[-0.03em]">
            <Reveal variant="rise" delay={500}>
              Digging into every layer of how computers work is my habit.
            </Reveal>
          </p>
        </div>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
          {/* Shown without a reveal: it is the largest text on first paint, so hiding it delays LCP. */}
          <p className="text-muted pointer-events-auto max-w-xl text-[clamp(1rem,1.3vw,1.125rem)] leading-relaxed">
            Software engineer building end to end across front-end, back-end, system architecture,
            and infrastructure, and a security hobbyist who has reported bugs to{' '}
            <a href={PROOF.sony} target="_blank" rel="noopener" className={proofLink}>
              Sony
            </a>{' '}
            and{' '}
            <a href={PROOF.dcard} target="_blank" rel="noopener" className={proofLink}>
              Dcard
            </a>
            , ranked #9 on{' '}
            <a href={PROOF.hitcon} target="_blank" rel="noopener" className={proofLink}>
              HITCON ZeroDay
            </a>
            , and holds{' '}
            <a href={PROOF.securityPlus} target="_blank" rel="noopener" className={proofLink}>
              CompTIA Security+
            </a>
            .
          </p>
          <RevealBox
            delay={850}
            className="pointer-events-auto flex flex-wrap items-center gap-x-6 gap-y-3"
          >
            <a
              href={GITHUB_PROFILE_URL}
              target="_blank"
              rel="noopener"
              className="bg-paper hover:bg-cobalt hover:text-paper text-bg inline-flex h-12 items-center rounded-[10px] px-5 font-medium transition-colors active:translate-y-px"
            >
              See my GitHub ↗
            </a>
            <a
              href="/story"
              className="decoration-line hover:decoration-ink rounded underline underline-offset-4 transition-colors"
            >
              My story
            </a>
          </RevealBox>
        </div>
      </div>
    </section>
  )
}
