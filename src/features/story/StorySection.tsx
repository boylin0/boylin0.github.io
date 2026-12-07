import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { Reveal } from '@/components/Reveal'
import { SectionTitle } from '@/components/SectionTitle'
import { useMotionPrefs } from '@/hooks/use-motion-prefs'
import { cn } from '@/lib/utils'
import { FlashGameVisual, KeypressVisual } from './StoryVisuals'

const PAST = [
  'It started in the early 2010s, at an old desktop computer.',
  'Flash still ran the web, and a browser tab was enough to play almost any game.',
  'I was bad at them. The hearts ran out and the same GAME OVER came back every time.',
  'So I stopped playing and looked inside. Somewhere in memory sat the byte that held my score.',
  'I changed it and wrote my own cheats. Seeing how the game worked beat winning it.',
]

const NOW = [
  'Today I follow a single keypress all the way through the machine.',
  'It starts as a voltage on a pin, a 3.3 V edge on a copper trace.',
  'Firmware turns it into a scan code, and the kernel turns that into an input event.',
  'Then it crosses the network to a server that answers.',
  "I've opened most of these layers, from the board to the servers.",
  'Flash is gone, and AI writes much of the code now.',
  "I'm still doing what I did back then: taking things apart to see how they work.",
]

/** Opacity of a beat that is not the one being read. */
const RESTING_OPACITY = 0.4

/**
 * Where a beat becomes the one being read, as a share of the viewport height from the top.
 * Narrow screens keep the visual pinned at the top, so the reading line sits lower.
 */
const READING_LINE = { wide: 0.5, narrow: 0.74 }

const WIDE = '(min-width: 1024px)'

const beatText =
  'max-w-[24ch] text-[clamp(1.5rem,1rem_+_1.6vw,2.6rem)] leading-[1.2] font-medium tracking-[-0.02em] text-balance'

/** Index of the beat crossing the reading line, or 0 before the first one reaches it. */
function useActiveBeat(beats: RefObject<(HTMLElement | null)[]>) {
  const [active, setActive] = useState(0)

  useEffect(() => {
    const media = window.matchMedia(WIDE)
    let observer: IntersectionObserver | null = null

    const observe = () => {
      observer?.disconnect()
      const line = media.matches ? READING_LINE.wide : READING_LINE.narrow
      const top = `${-line * 100}%`
      const bottom = `${-(1 - line) * 100}%`
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            const index = beats.current.indexOf(entry.target as HTMLElement)
            if (index >= 0) setActive(index)
          }
        },
        { rootMargin: `${top} 0px ${bottom} 0px` },
      )
      for (const beat of beats.current) if (beat) observer.observe(beat)
    }

    observe()
    media.addEventListener('change', observe)
    return () => {
      media.removeEventListener('change', observe)
      observer?.disconnect()
    }
  }, [beats])

  return active
}

/**
 * A chapter read by scrolling: its short beats pass a reading line one at a time while the
 * visual stays pinned beside them, playing the beat being read. Narrow screens pin the visual
 * above the beats instead.
 */
function Chapter({
  beats,
  visual,
  side,
  lead,
}: {
  beats: readonly string[]
  visual: (cue: number) => ReactNode
  side: 'left' | 'right'
  lead?: ReactNode
}) {
  const refs = useRef<(HTMLElement | null)[]>([])
  const active = useActiveBeat(refs)
  const { still } = useMotionPrefs()

  return (
    <div
      className={cn(
        'relative min-[1024px]:grid min-[1024px]:items-start min-[1024px]:gap-x-10',
        '[--visual:min(50vw,52rem,calc(100svh-7rem))]',
        side === 'right'
          ? 'min-[1024px]:grid-cols-[minmax(0,1fr)_var(--visual)]'
          : 'min-[1024px]:grid-cols-[var(--visual)_minmax(0,1fr)]',
      )}
    >
      <div
        className={cn(
          'bg-bg sticky top-0 z-10 pt-[calc(env(safe-area-inset-top)+4.5rem)] pb-4',
          'min-[1024px]:flex min-[1024px]:h-svh min-[1024px]:items-center min-[1024px]:bg-transparent min-[1024px]:p-0',
          side === 'right'
            ? 'min-[1024px]:col-start-2 min-[1024px]:-mr-[min(var(--gutter-right)-1rem,4vw)]'
            : 'min-[1024px]:col-start-1 min-[1024px]:-ml-[min(var(--gutter-left)-1rem,4vw)]',
        )}
      >
        <div className="mx-auto w-full max-w-xl min-[1024px]:max-w-none">{visual(active)}</div>
      </div>

      <div
        className={cn(
          'min-[1024px]:row-start-1 min-[1024px]:py-[25svh]',
          side === 'right' ? 'min-[1024px]:col-start-1' : 'min-[1024px]:col-start-2',
        )}
      >
        {lead}
        {beats.map((beat, index) => (
          <p
            key={beat}
            ref={(element) => {
              refs.current[index] = element
            }}
            className={cn(
              beatText,
              'flex min-h-[45svh] items-center transition-opacity duration-500 min-[1024px]:min-h-[55svh]',
            )}
            style={{ opacity: still || index === active ? 1 : RESTING_OPACITY }}
          >
            {beat}
          </p>
        ))}
      </div>
    </div>
  )
}

export function StorySection() {
  return (
    <section
      aria-labelledby="story-title"
      className="pr-(--gutter-right) pb-(--section-space) pl-(--gutter-left)"
    >
      <SectionTitle id="story-title" title="My Story" level="h1" />
      <Chapter
        beats={PAST}
        side="right"
        visual={(cue) => <FlashGameVisual cue={cue} />}
        lead={
          <div className="flex items-center gap-4 pt-10 min-[1024px]:pt-0">
            <Avatar className="@container size-12" size={48} />
            <h2 className="text-muted text-lg">
              <Reveal variant="rise">How it started</Reveal>
            </h2>
          </div>
        }
      />

      <Chapter beats={NOW} side="left" visual={(cue) => <KeypressVisual cue={cue} />} />
    </section>
  )
}
