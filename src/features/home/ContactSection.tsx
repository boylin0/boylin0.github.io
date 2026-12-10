import { MeshGradient } from '@paper-design/shaders-react'
import { useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { Reveal, RevealBox } from '@/components/Reveal'
import { useMotionPrefs } from '@/hooks/use-motion-prefs'
import { useShaderSurface } from '@/hooks/use-shader-surface'
import { CONTACT_ID } from '@/lib/sections'
import { CONTACT_EMAIL, GITHUB_PROFILE_URL } from '@/lib/site'

/** Milliseconds the copy confirmation stays on the button. */
const COPIED_MS = 2000

/** Every color keeps the white text above 4.5:1. */
const MESH_COLORS = ['#4655ff', '#7a3cf0', '#2a2fcf', '#1b1f8a']

const button =
  'inline-flex h-12 items-center justify-center rounded-[10px] px-5 font-medium transition-colors active:translate-y-px'

export function ContactSection() {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const { still } = useMotionPrefs()
  const shader = useShaderSurface()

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
      className="bg-cobalt text-paper relative isolate mr-(--gutter-right) mb-[clamp(3rem,6vw,5rem)] ml-(--gutter-left) overflow-hidden rounded-(--radius) px-[clamp(1.5rem,6vw,6rem)] py-[clamp(3.5rem,8vw,6rem)]"
    >
      {shader.ready && (
        <MeshGradient
          aria-hidden="true"
          className="animate-in fade-in absolute inset-0 -z-10 duration-1000"
          colors={MESH_COLORS}
          distortion={0.8}
          swirl={0.35}
          grainOverlay={0.12}
          speed={still ? 0 : 0.25}
          frame={8000}
          minPixelRatio={shader.minPixelRatio}
          maxPixelCount={shader.maxPixelCount}
        />
      )}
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
