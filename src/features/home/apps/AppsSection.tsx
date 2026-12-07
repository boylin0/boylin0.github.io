import {
  type MotionValue,
  motion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react'
import type { ReactNode } from 'react'
import { Reveal } from '@/components/Reveal'
import { SectionTitle } from '@/components/SectionTitle'
import { useMotionPrefs } from '@/hooks/use-motion-prefs'
import { APPS_ID } from '@/lib/sections'
import { GITHUB_PROFILE_URL } from '@/lib/site'
import { Carousel, CarouselItem } from './Carousel'
import { TypomendCard } from './TypomendCard'
import { ChecklistVisual, FlappyVisual } from './visuals'

const MAX_BEND_DEG = 6
/** Scroll speed, in pixels per second, that bends a card by one degree. */
const PX_PER_SEC_PER_DEG = 240

type AppCard = {
  title: string
  /** BCP 47 language of the title when it is not English. */
  titleLang?: string
  summary: string
  visual: ReactNode
  href: string
}

const APPS: AppCard[] = [
  {
    title: 'FlappyBird',
    summary: 'A browser game with a duck.',
    href: '/flappybird/',
    visual: <FlappyVisual />,
  },
  {
    title: 'LiveABC 自動產生解答工具',
    titleLang: 'zh-Hant',
    summary: 'Answer keys for the NPTU LiveABC course.',
    href: '/liveabc/',
    visual: <ChecklistVisual />,
  },
]

const REPOS = [
  { name: 'Popoo', summary: 'Real-time multiplayer battle game.' },
  {
    name: 'joke-chat',
    summary: 'Chatbot that tells jokes in Traditional Chinese.',
  },
  { name: 'apkmerger-gui', summary: 'Merges split APKs into one.' },
  { name: 'plagiarism_analyzer', summary: 'Detects plagiarism in source code.' },
  { name: 'FileShredder', summary: 'Deletes files beyond recovery.' },
] as const

/** A CSS transform that tilts the cards in proportion to the smoothed scroll speed. */
function useScrollBend(): MotionValue<string> {
  const { scrollY } = useScroll()
  const velocity = useVelocity(scrollY)
  const smooth = useSpring(velocity, { stiffness: 220, damping: 36, mass: 0.5 })
  return useTransform(smooth, (speed) => {
    const angle = Math.max(-MAX_BEND_DEG, Math.min(MAX_BEND_DEG, speed / PX_PER_SEC_PER_DEG))
    return `perspective(1200px) rotateX(${angle.toFixed(2)}deg) skewY(${(angle * 0.3).toFixed(2)}deg)`
  })
}

function Card({ app, bend }: { app: AppCard; bend: MotionValue<string> | 'none' }) {
  return (
    <a href={app.href} className="group block rounded-(--radius)">
      <motion.div
        aria-hidden="true"
        style={{ transform: bend }}
        className="bg-night relative aspect-[16/10] overflow-hidden rounded-(--radius)"
      >
        <div className="absolute inset-0 transition-transform duration-500 ease-out group-hover:scale-[1.03]">
          {app.visual}
        </div>
      </motion.div>
      <h3
        lang={app.titleLang}
        className="group-hover:text-cobalt-soft mt-5 text-2xl font-semibold tracking-[-0.02em] transition-colors"
      >
        <Reveal variant="rise">{app.title}</Reveal>
      </h3>
      <p className="text-muted mt-2 max-w-xl">
        <Reveal delay={150}>{app.summary}</Reveal>
      </p>
    </a>
  )
}

/** Other public repositories, listed by name with their GitHub description. */
function RepoList() {
  return (
    <div className="bg-night flex h-full flex-col rounded-(--radius) p-[clamp(1.25rem,2vw,1.75rem)]">
      <h3 className="text-2xl font-semibold tracking-[-0.02em]">
        <Reveal variant="rise">More on GitHub</Reveal>
      </h3>
      <ul className="mt-4">
        {REPOS.map(({ name, summary }) => (
          <li key={name}>
            <a
              href={`${GITHUB_PROFILE_URL}/${name}`}
              target="_blank"
              rel="noopener"
              className="group border-line block border-t py-2.5"
            >
              <span className="group-hover:text-cobalt-soft block font-medium transition-colors">
                <Reveal>{`${name} ↗`}</Reveal>
              </span>
              <span className="text-muted block text-sm">
                <Reveal delay={100}>{summary}</Reveal>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <a
        href={`${GITHUB_PROFILE_URL}?tab=repositories`}
        target="_blank"
        rel="noopener"
        className="border-line hover:text-cobalt-soft mt-auto border-t pt-3 font-medium transition-colors"
      >
        <Reveal>All repositories ↗</Reveal>
      </a>
    </div>
  )
}

export function AppsSection() {
  const { still } = useMotionPrefs()
  const bend = useScrollBend()

  return (
    <section
      id={APPS_ID}
      aria-labelledby="apps-title"
      className="pr-(--gutter-right) pb-(--section-space) pl-(--gutter-left)"
    >
      <SectionTitle id="apps-title" title="Things I built" />
      <div className="mt-12">
        <Carousel label="Apps">
          <CarouselItem>
            <TypomendCard bend={still ? 'none' : bend} />
          </CarouselItem>
          {APPS.map((app) => (
            <CarouselItem key={app.title}>
              <Card app={app} bend={still ? 'none' : bend} />
            </CarouselItem>
          ))}
          <CarouselItem>
            <RepoList />
          </CarouselItem>
        </Carousel>
      </div>
    </section>
  )
}
