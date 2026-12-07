import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { useMotionPrefs } from '@/hooks/use-motion-prefs'
import { cn } from '@/lib/utils'

/** Share of the visible width that one press of an arrow button scrolls. */
const PAGE_FRACTION = 0.8

const arrow =
  'bg-night hover:bg-ink hover:text-bg inline-flex size-11 items-center justify-center rounded-full text-lg transition-colors disabled:pointer-events-none disabled:opacity-30'

/**
 * A row of equal-width items that scrolls sideways within the content column. The edge that
 * still has items beyond it fades out.
 */
export function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null)
  const { still } = useMotionPrefs()
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(false)

  const update = useCallback(() => {
    const list = ref.current
    if (!list) return
    setAtStart(list.scrollLeft <= 1)
    setAtEnd(list.scrollLeft + list.clientWidth >= list.scrollWidth - 1)
  }, [])

  useEffect(() => {
    const list = ref.current
    if (!list) return
    update()
    const observer = new ResizeObserver(update)
    observer.observe(list)
    list.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', update)
    }
  }, [update])

  const page = (direction: 1 | -1) => {
    const list = ref.current
    if (!list) return
    list.scrollBy({
      left: direction * list.clientWidth * PAGE_FRACTION,
      behavior: still ? 'instant' : 'smooth',
    })
  }

  return (
    <div>
      <ul
        ref={ref}
        // A scrollable region must be reachable by keyboard to scroll with the arrow keys.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the list itself is the scroll container
        tabIndex={0}
        aria-label={label}
        data-at-start={atStart || undefined}
        data-at-end={atEnd || undefined}
        className="carousel flex snap-x snap-mandatory gap-6 overflow-x-auto"
      >
        {children}
      </ul>
      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          aria-label="Scroll left"
          disabled={atStart}
          onClick={() => page(-1)}
          className={arrow}
        >
          ←
        </button>
        <button
          type="button"
          aria-label="Scroll right"
          disabled={atEnd}
          onClick={() => page(1)}
          className={arrow}
        >
          →
        </button>
      </div>
    </div>
  )
}

/** One item of a `Carousel`; all items share this width. */
export function CarouselItem({ children, className }: { children: ReactNode; className?: string }) {
  return <li className={cn('w-[min(26rem,78vw)] shrink-0 snap-start', className)}>{children}</li>
}
