/** Pipe gaps as percentages of the card height, repeated twice for a seamless loop. */
const PIPES = [
  { top: 30, bottom: 38 },
  { top: 48, bottom: 22 },
  { top: 22, bottom: 46 },
  { top: 40, bottom: 30 },
]

export function FlappyVisual() {
  return (
    <div className="bg-night absolute inset-0 overflow-hidden">
      <div className="flappy-pipes">
        {[...PIPES, ...PIPES].map((pipe, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list that never reorders
            key={i}
            style={
              { '--top': `${pipe.top}%`, '--bottom': `${pipe.bottom}%` } as React.CSSProperties
            }
          />
        ))}
      </div>
      <span className="flappy-bird" />
    </div>
  )
}

export function ChecklistVisual() {
  return (
    <div className="bg-night absolute inset-0 flex flex-col justify-center gap-3 px-[12%]">
      {[68, 82, 56].map((width) => (
        <div
          key={width}
          className="checklist-row bg-pill flex items-center gap-3 rounded-lg px-4 py-3"
        >
          <svg viewBox="0 0 20 20" className="text-cobalt size-5 shrink-0" aria-hidden="true">
            <circle cx="10" cy="10" r="10" fill="currentColor" />
            <path
              d="M5.5 10.5l3 3 6-6.5"
              fill="none"
              stroke="var(--paper)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="bg-paper/25 h-2 rounded-full" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  )
}
