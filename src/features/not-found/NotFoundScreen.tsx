import { useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { Reveal } from '@/components/Reveal'

/** The page for any address the site does not have, laid out like the home page's hero. */
export function NotFoundScreen() {
  // The page is built ahead of time, so the requested address is only known in the browser.
  const [pathname, setPathname] = useState('')
  useEffect(() => setPathname(window.location.pathname), [])

  return (
    <section
      aria-labelledby="not-found-title"
      className="flex min-h-[clamp(560px,100svh,1080px)] flex-col justify-end pr-(--gutter-right) pb-[clamp(2.5rem,7vh,5rem)] pl-(--gutter-left)"
    >
      <div className="flex flex-wrap items-end gap-x-[clamp(1rem,2.4vw,2.25rem)] gap-y-4">
        <Avatar className="@container size-[clamp(4rem,1.5rem_+_7vw,8.75rem)]" size={140} />
        <p
          aria-hidden="true"
          className="text-[clamp(4rem,2rem_+_9vw,11rem)] leading-[0.9] font-semibold tracking-[-0.05em]"
        >
          <Reveal variant="chars">404</Reveal>
        </p>
      </div>
      <h1
        id="not-found-title"
        className="mt-[clamp(1.25rem,3vw,2.5rem)] text-[clamp(1.5rem,1rem_+_1.4vw,2.25rem)] leading-[1.05] font-semibold tracking-[-0.03em]"
      >
        <Reveal variant="rise" delay={300}>
          Page not found
        </Reveal>
      </h1>
      <p className="text-muted mt-4 max-w-xl text-[clamp(1rem,1.3vw,1.125rem)] leading-relaxed break-words">
        {pathname ? <code className="text-ink">{pathname}</code> : 'This address'} isn&apos;t a page
        on this site. The link may be out of date, or the address may have a typo.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <a
          href="/"
          className="bg-paper hover:bg-cobalt hover:text-paper text-bg inline-flex h-12 items-center rounded-[10px] px-5 font-medium transition-colors active:translate-y-px"
        >
          Go to the home page
        </a>
        <button
          type="button"
          onClick={() => window.history.back()}
          className="decoration-line hover:decoration-ink inline-flex h-12 items-center rounded underline underline-offset-4 transition-colors"
        >
          Go back
        </button>
      </div>
    </section>
  )
}
