import { Reveal } from './Reveal'

/** The heading row shared by the home page sections and the story page. */
export function SectionTitle({
  id,
  title,
  aside,
  level: Heading = 'h2',
}: {
  id: string
  title: string
  aside?: string
  /** h1 where the title heads its own page. */
  level?: 'h1' | 'h2'
}) {
  return (
    <div className="border-line flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b pb-6">
      <Heading
        id={id}
        className="text-[clamp(2rem,1.25rem_+_2.4vw,3.5rem)] leading-none font-semibold tracking-[-0.03em]"
      >
        <Reveal variant="chars">{title}</Reveal>
      </Heading>
      {aside && (
        <p className="text-muted max-w-xs">
          <Reveal delay={200}>{aside}</Reveal>
        </p>
      )}
    </div>
  )
}
