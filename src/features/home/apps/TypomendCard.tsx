import { type MotionValue, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { Reveal } from '@/components/Reveal'
import { useInView } from '@/hooks/use-in-view'
import { useMotionPrefs } from '@/hooks/use-motion-prefs'
import { usePageVisible } from '@/hooks/use-page-visible'
import { TYPOMEND_REPO_URL, TYPOMEND_URL } from '@/lib/site'
import demoVideo from './media/typomend-demo.mp4'
import demoPoster from './media/typomend-demo.webp?url'

const link =
  'decoration-line hover:text-cobalt-soft hover:decoration-cobalt-soft rounded underline underline-offset-4 transition-colors'

/** The demo recording from the Typomend repository. Plays only while visible and motion is on. */
function DemoVideo() {
  const ref = useRef<HTMLVideoElement>(null)
  const { still } = useMotionPrefs()
  const inView = useInView(ref)
  const pageVisible = usePageVisible()
  const playing = !still && inView && pageVisible

  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (playing) {
      // Browsers may refuse to autoplay, for example in power saving mode; the poster stays.
      video.play().catch(() => {})
    } else {
      video.pause()
    }
  }, [playing])

  return (
    <video
      ref={ref}
      src={demoVideo}
      poster={demoPoster}
      width={960}
      height={600}
      muted
      loop
      playsInline
      preload="none"
      aria-label="Typing 明天我因該會準時到 with a Chinese input method. Typomend replaces 因該 with 應該, then mends 以經 to 已經 on the next line."
      className="block h-full w-full object-cover"
    />
  )
}

export function TypomendCard({ bend }: { bend: MotionValue<string> | 'none' }) {
  return (
    <article aria-labelledby="typomend-title">
      <motion.div
        style={{ transform: bend }}
        className="bg-cobalt aspect-[16/10] overflow-hidden rounded-(--radius)"
      >
        <DemoVideo />
      </motion.div>
      <h3 id="typomend-title" className="mt-5 text-2xl font-semibold tracking-[-0.02em]">
        <Reveal variant="rise">Typomend</Reveal>
      </h3>
      <p className="text-muted mt-2">
        <Reveal delay={150}>
          Fixes typos your input method commits, in any Windows app. Built because typing with input
          methods felt clumsy.
        </Reveal>
      </p>
      <div className="mt-3 flex gap-5">
        <a href={TYPOMEND_URL} target="_blank" rel="noopener" className={link}>
          <Reveal delay={250}>Website ↗</Reveal>
        </a>
        <a href={TYPOMEND_REPO_URL} target="_blank" rel="noopener" className={link}>
          <Reveal delay={300}>Source ↗</Reveal>
        </a>
      </div>
    </article>
  )
}
