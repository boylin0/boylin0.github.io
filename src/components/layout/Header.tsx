import { DropdownMenu } from 'radix-ui'
import { useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { useHeroPlaying } from '@/hooks/use-motion-prefs'
import { ACTIVITY_ID, APPS_ID, CONTACT_ID, HERO_STAGE_ID, SKILLS_ID } from '@/lib/sections'
import { GITHUB_PROFILE_URL } from '@/lib/site'
import { cn } from '@/lib/utils'

/** How far up the viewport the bottom of the hero must scroll before the header turns solid. */
const SOLID_AFTER = '35%'

const STORY_PATH = '/story'

/** Sections of the home page in page order; contact is reached through its own button. */
const SECTION_LINKS = [
  { id: SKILLS_ID, label: 'Skills' },
  { id: APPS_ID, label: 'Apps' },
  { id: ACTIVITY_ID, label: 'Activity' },
] as const

const SPIED_IDS = [...SECTION_LINKS.map(({ id }) => id), CONTACT_ID]

/** Where a section becomes the current one, as a share of the viewport height from the top. */
const READING_LINE = 0.4

const button =
  'inline-flex h-11 items-center justify-center rounded-[10px] px-4 font-medium transition-colors active:translate-y-px'
const pill = 'bg-night/80 hover:bg-ink hover:text-bg backdrop-blur-md'
const menuItem =
  'data-highlighted:bg-pill data-highlighted:text-cobalt-soft aria-[current]:text-cobalt-soft rounded-[10px] px-4 py-3 text-2xl font-medium outline-none'

/** True once most of the hero has scrolled out of view, and always on pages without one. */
function usePastHero(): boolean {
  const [pastHero, setPastHero] = useState(false)
  useEffect(() => {
    const hero = document.getElementById(HERO_STAGE_ID)
    if (!hero) {
      setPastHero(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => setPastHero(entry ? !entry.isIntersecting : false),
      { rootMargin: `-${SOLID_AFTER} 0px 0px 0px` },
    )
    observer.observe(hero)
    return () => observer.disconnect()
  }, [])
  return pastHero
}

/**
 * The id of the section the reader is in: the last one whose top has passed the reading line,
 * or the last section once the page is scrolled to the end. Null above the first section and
 * on pages without these sections.
 */
function useCurrentSection(ids: readonly string[]): string | null {
  const [current, setCurrent] = useState<string | null>(null)
  useEffect(() => {
    const sections = ids
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => section !== null)
    if (sections.length === 0) return

    let frame = 0
    const update = () => {
      frame = 0
      const line = window.innerHeight * READING_LINE
      let found: string | null = null
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= line) found = section.id
      }
      const root = document.documentElement
      if (window.scrollY + window.innerHeight >= root.scrollHeight - 2) {
        found = sections[sections.length - 1]?.id ?? found
      }
      setCurrent(found)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [ids])
  return current
}

/** `path` is the pathname of the page the header is rendered on. */
export function Header({ path }: { path: string }) {
  const pastHero = usePastHero()
  const current = useCurrentSection(SPIED_IDS)
  const onStory = path.replace(/\/$/, '') === STORY_PATH
  const heroPlaying = useHeroPlaying()

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-3 pt-[max(1.25rem,env(safe-area-inset-top))] pr-(--gutter-right) pb-4 pl-(--gutter-left) transition-colors duration-300',
        pastHero && 'bg-bg/80 backdrop-blur-md',
      )}
    >
      <a href="/#top" className="flex items-center rounded-md text-xl font-bold tracking-[-0.02em]">
        <span
          aria-hidden="true"
          className={cn(
            'overflow-hidden transition-[width,margin,opacity] duration-200',
            pastHero ? 'mr-2.5 w-8 opacity-100' : 'mr-0 w-0 opacity-0',
          )}
        >
          <Avatar className="@container size-8" size={48} />
        </span>
        boylin0
      </a>

      <nav aria-label="Main" className="flex flex-1 items-center gap-2">
        {/* The story is a page of its own, so it sits apart from the home page's sections. */}
        <span aria-hidden="true" className="bg-line mx-3 h-5 w-px max-[1023px]:hidden" />
        <a
          href={STORY_PATH}
          aria-current={onStory ? 'page' : undefined}
          className={cn(
            'rounded-md px-1 py-2 font-medium underline-offset-8 transition-colors max-[1023px]:hidden',
            onStory
              ? 'text-paper decoration-cobalt underline decoration-2'
              : 'text-muted hover:text-paper',
            !onStory && heroPlaying && 'story-shimmer',
          )}
        >
          My Story
        </a>

        <div className="ml-auto flex items-center gap-2">
          <div className="bg-night/80 flex items-center gap-1 rounded-[12px] p-1 backdrop-blur-md max-[1023px]:hidden">
            {SECTION_LINKS.map(({ id, label }) => (
              <a
                key={id}
                href={`/#${id}`}
                aria-current={current === id ? 'location' : undefined}
                className={cn(
                  'inline-flex h-9 items-center rounded-[8px] px-3.5 font-medium transition-colors',
                  current === id ? 'bg-ink text-bg' : 'text-muted hover:text-paper',
                )}
              >
                {label}
              </a>
            ))}
          </div>
          <a
            href={`/#${CONTACT_ID}`}
            aria-current={current === CONTACT_ID ? 'location' : undefined}
            className={cn(
              button,
              'bg-cobalt text-paper hover:bg-ink hover:text-bg max-[30rem]:hidden',
              current === CONTACT_ID && 'ring-paper/70 ring-offset-bg ring-2 ring-offset-2',
            )}
          >
            Let&apos;s talk
          </a>
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger className={cn(button, pill, 'min-[1024px]:hidden')}>
              Menu
            </DropdownMenu.Trigger>
            <DropdownMenu.Content
              align="end"
              sideOffset={10}
              className="bg-night border-line z-30 flex min-w-56 flex-col rounded-(--radius) border p-2 shadow-[0_24px_60px_rgba(0,0,0,0.5)]"
            >
              <DropdownMenu.Item asChild>
                <a
                  href={STORY_PATH}
                  aria-current={onStory ? 'page' : undefined}
                  className={menuItem}
                >
                  My Story
                </a>
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="bg-line mx-4 my-1 h-px" />
              {[...SECTION_LINKS, { id: CONTACT_ID, label: 'Contact' }].map(({ id, label }) => (
                <DropdownMenu.Item key={id} asChild>
                  <a
                    href={`/#${id}`}
                    aria-current={current === id ? 'location' : undefined}
                    className={menuItem}
                  >
                    {label}
                  </a>
                </DropdownMenu.Item>
              ))}
              <DropdownMenu.Separator className="bg-line mx-4 my-1 h-px" />
              <DropdownMenu.Item asChild>
                {/* The arrow marks the one item that leaves the site in a new tab. */}
                <a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener" className={menuItem}>
                  GitHub ↗
                </a>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </div>
      </nav>
    </header>
  )
}
