/**
 * Generates the animated FlappyDuck preview shown on the home page's app card and writes it to
 * src/features/home/apps/media/flappy-preview.svg.
 *
 * The duck hops under gravity at a fixed rhythm, and each pipe's gap is placed where the duck
 * passes, so it always flies through. The animation loops seamlessly and rests on its first
 * frame under reduced motion.
 *
 * Usage: pnpm flappy-preview
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const DUCK = path.join(ROOT, 'legacy/src/features/flappybird/media/duck.png')
const OUTPUT = path.join(ROOT, 'src/features/home/apps/media/flappy-preview.svg')

/** The card is 16:10. */
const WIDTH = 480
const HEIGHT = 300

/** Colours sampled from the game's sky and pipe sprites. */
const SKY = '#9acefe'
const PIPE_EDGE = '#595656'
const PIPE_STOPS = [
  [0, '#a4be61'],
  [0.35, '#abb54b'],
  [0.6, '#99a944'],
  [1, '#6f9039'],
] as const

const PIPE_WIDTH = 60
const HEAD_WIDTH = 72
const HEAD_HEIGHT = 26
const EDGE = 4
const GAP = 112
/** Distance between the left edges of two neighbouring pipes. */
const SPACING = 176
/** Pipes in one loop; the pattern of gaps repeats after them. */
const PIPES_PER_LOOP = 4
/** Left edge of the first pipe at the start of the loop. */
const FIRST_PIPE_X = 260

/** Horizontal speed, in pixels per second. */
const SPEED = 110
/** Downward acceleration, in pixels per second squared. */
const GRAVITY = 400
const DUCK_X = 140
const DUCK_WIDTH = 48
const DUCK_HEIGHT = 46
/** The duck's height at each flap, two flaps per pipe, repeating every loop. */
const FLAP_HEIGHTS = [150, 142, 120, 128, 162, 170, 146, 152]

const LOOP = (SPACING * PIPES_PER_LOOP) / SPEED
const HOP = SPACING / SPEED / 2
/** Seconds between keyframes of the duck. */
const STEP = 1 / 30

/** The time the first pipe's centre passes the duck. */
const FIRST_CROSSING = (FIRST_PIPE_X + PIPE_WIDTH / 2 - DUCK_X) / SPEED
/** Flaps are timed so each pipe passes the duck halfway through a hop. */
const FIRST_FLAP = FIRST_CROSSING - HOP / 2

const round = (value: number) => Math.round(value * 100) / 100
const mod = (value: number, size: number) => ((value % size) + size) % size

/** The duck's height and vertical speed at time `t` within the loop. */
function duckAt(t: number): { y: number; v: number } {
  const sinceFirst = mod(t - FIRST_FLAP, LOOP)
  const hop = Math.floor(sinceFirst / HOP)
  const into = sinceFirst - hop * HOP
  const from = FLAP_HEIGHTS[hop % FLAP_HEIGHTS.length] as number
  const to = FLAP_HEIGHTS[(hop + 1) % FLAP_HEIGHTS.length] as number
  // The upward speed that lands the next flap at its height after one hop.
  const lift = (0.5 * GRAVITY * HOP * HOP - (to - from)) / HOP
  return { y: from - lift * into + 0.5 * GRAVITY * into * into, v: -lift + GRAVITY * into }
}

/** Gap centre of each pipe in the loop: the middle of the duck's path while it is inside. */
function gapCentres(): number[] {
  const inside = (PIPE_WIDTH + DUCK_WIDTH) / SPEED / 2
  return Array.from({ length: PIPES_PER_LOOP }, (_, index) => {
    const crossing = FIRST_CROSSING + (index * SPACING) / SPEED
    const heights: number[] = []
    for (let t = crossing - inside; t <= crossing + inside; t += 0.01) heights.push(duckAt(t).y)
    const top = Math.min(...heights)
    const bottom = Math.max(...heights)
    if (bottom - top + DUCK_HEIGHT > GAP - 8) {
      throw new Error(`pipe ${index}: the duck's path needs ${round(bottom - top)}px of the gap`)
    }
    return (top + bottom) / 2
  })
}

function pipe(x: number, gapCentre: number) {
  const gapTop = gapCentre - GAP / 2
  const gapBottom = gapCentre + GAP / 2
  const headX = x - (HEAD_WIDTH - PIPE_WIDTH) / 2
  const part = (px: number, py: number, w: number, h: number) =>
    `<rect x="${round(px)}" y="${round(py)}" width="${w}" height="${round(h)}" fill="${PIPE_EDGE}"/>` +
    `<rect x="${round(px + EDGE)}" y="${round(py + EDGE)}" width="${w - EDGE * 2}" height="${round(h - EDGE * 2)}" fill="url(#pipe)"/>`
  return [
    part(x, -EDGE, PIPE_WIDTH, gapTop - HEAD_HEIGHT + EDGE * 2),
    part(headX, gapTop - HEAD_HEIGHT, HEAD_WIDTH, HEAD_HEIGHT),
    part(headX, gapBottom, HEAD_WIDTH, HEAD_HEIGHT),
    part(
      x,
      gapBottom + HEAD_HEIGHT - EDGE,
      PIPE_WIDTH,
      HEIGHT - gapBottom - HEAD_HEIGHT + EDGE * 2,
    ),
  ].join('')
}

function duckTransform(t: number) {
  const { y, v } = duckAt(t)
  const tilt = Math.max(-25, Math.min(40, v * 0.15))
  return `translate(${DUCK_X}px,${round(y)}px) rotate(${round(tilt)}deg)`
}

async function main() {
  const gaps = gapCentres()
  const loopWidth = SPACING * PIPES_PER_LOOP
  // Every pipe that is on screen at any point of the loop, including those left of the first.
  const firstIndex = -Math.ceil((FIRST_PIPE_X + HEAD_WIDTH) / SPACING)
  const lastIndex = Math.ceil((loopWidth + WIDTH - FIRST_PIPE_X) / SPACING)
  const pipes = Array.from({ length: lastIndex - firstIndex + 1 }, (_, offset) => {
    const index = firstIndex + offset
    return pipe(FIRST_PIPE_X + index * SPACING, gaps[mod(index, PIPES_PER_LOOP)] as number)
  }).join('')

  const frames: string[] = []
  for (let t = 0; t < LOOP - STEP / 2; t += STEP) {
    frames.push(`${round((t / LOOP) * 100)}%{transform:${duckTransform(t)}}`)
  }
  frames.push(`100%{transform:${duckTransform(LOOP)}}`)

  const duck = (await readFile(DUCK)).toString('base64')
  const stops = PIPE_STOPS.map(
    ([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`,
  )
  const clouds = [
    [60, 52, 1],
    [250, 86, 0.8],
    [420, 40, 1.15],
  ]
    .map(
      ([x, y, scale]) =>
        `<g transform="translate(${x} ${y}) scale(${scale})" fill="#fff" opacity="0.85"><circle cx="0" cy="8" r="14"/><circle cx="18" cy="0" r="18"/><circle cx="38" cy="8" r="13"/><rect x="0" y="8" width="38" height="14"/></g>`,
    )
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="pipe">${stops.join('')}</linearGradient></defs>
<style>
.clouds{animation:clouds 24s linear infinite}
.pipes{animation:pipes ${round(LOOP)}s linear infinite}
.duck{transform:${duckTransform(0)};animation:duck ${round(LOOP)}s linear infinite}
@keyframes clouds{to{transform:translateX(-${WIDTH}px)}}
@keyframes pipes{to{transform:translateX(-${loopWidth}px)}}
@keyframes duck{${frames.join('')}}
@media (prefers-reduced-motion:reduce){.clouds,.pipes,.duck{animation:none}}
</style>
<rect width="${WIDTH}" height="${HEIGHT}" fill="${SKY}"/>
<g class="clouds">${clouds}<g transform="translate(${WIDTH} 0)">${clouds}</g></g>
<g class="pipes">${pipes}</g>
<g class="duck"><image href="data:image/png;base64,${duck}" x="${-DUCK_WIDTH / 2}" y="${-DUCK_HEIGHT / 2}" width="${DUCK_WIDTH}" height="${DUCK_HEIGHT}"/></g>
</svg>
`
  await writeFile(OUTPUT, svg)
}

await main()
