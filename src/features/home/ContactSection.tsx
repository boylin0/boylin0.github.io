import { useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { Reveal, RevealBox } from '@/components/Reveal'
import { CONTACT_ID } from '@/lib/sections'
import { CONTACT_EMAIL, GITHUB_PROFILE_URL } from '@/lib/site'

/** Milliseconds the copy confirmation stays on the button. */
const COPIED_MS = 2000

const button =
  'inline-flex h-12 items-center justify-center rounded-[10px] px-5 font-medium transition-colors active:translate-y-px'

export function ContactSection() {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (copy !== 'copied') return
    const id = window.setTimeout(() => setCopy('idle'), COPIED_MS)
    return () => window.clearTimeout(id)
  }, [copy])

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL)
      setCopy('copied')
    } catch {
      setCopy('failed')
    }
  }

  return (
    <section
      id={CONTACT_ID}
      aria-labelledby="contact-title"
      className="bg-cobalt text-paper mr-(--gutter-right) mb-[clamp(3rem,6vw,5rem)] ml-(--gutter-left) rounded-(--radius) px-[clamp(1.5rem,6vw,6rem)] py-[clamp(3.5rem,8vw,6rem)]"
    >
      <div className="flex flex-wrap items-end gap-x-[clamp(1rem,2.5vw,2rem)] gap-y-5">
        <Avatar
          className="ring-paper/30 @container size-[clamp(3.5rem,2.5rem_+_2vw,5rem)] ring-4"
          size={80}
        />
        <h2
          id="contact-title"
          className="text-[clamp(2.5rem,1.5rem_+_3.6vw,5rem)] leading-[0.95] font-semibold tracking-[-0.035em]"
        >
          <Reveal variant="rise">
            Have a project
            <br />
            or a question?
          </Reveal>
        </h2>
      </div>

      <RevealBox delay={300} className="mt-12 flex flex-wrap items-center gap-3">
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className={`${button} bg-paper text-bg hover:bg-bg hover:text-paper max-[480px]:w-full`}
        >
          {CONTACT_EMAIL}
        </a>
        <button
          type="button"
          onClick={copyEmail}
          className={`${button} bg-paper/15 text-paper hover:bg-paper hover:text-bg`}
        >
          {copy === 'copied' ? `Copied ${CONTACT_EMAIL}` : 'Copy address'}
        </button>
        <a
          href={GITHUB_PROFILE_URL}
          target="_blank"
          rel="noopener"
          className={`${button} text-paper decoration-paper/40 hover:decoration-paper underline underline-offset-4`}
        >
          Or find me on GitHub ↗
        </a>
      </RevealBox>

      <p aria-live="polite" className="text-paper mt-6 min-h-6 text-sm">
        {copy === 'failed' && (
          <>
            Copy this address: <span className="select-all">{CONTACT_EMAIL}</span>
          </>
        )}
      </p>
    </section>
  )
}
