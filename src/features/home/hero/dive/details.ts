import {
  CatmullRomCurve3,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { PALETTE, toon } from '@/lib/scene/materials'
import { block, boxes, label, MATS, SHAPES, setInstance } from './kit'
import { GAP, PLATE, type Tick } from './layers'
import { LAYER_NAMES } from './names'

type Detail = (content: Group, disposables: (() => void)[]) => (tick: Tick) => void

const loop = (time: number, period: number) => (time % period) / period

/** The layer under this one; below the last layer the dive starts over at the first. */
const nextName = (index: number) => {
  const n = LAYER_NAMES.length
  const next = (index + 1) % n
  return `${String(next + 1).padStart(2, '0')} ${LAYER_NAMES[next]}`
}

/** How strongly the captions show; they sit behind the hero's own text, so they stay faint. */
const CAPTION_OPACITY = 0.32

/**
 * The layer's place in the dive and its name, standing behind the plate and leaning back toward
 * the camera. The caption rides on the lid, so it swings away as the layer opens.
 */
export function caption(content: Group, index: number, disposables: (() => void)[]) {
  const group = new Group()
  group.position.set(-6.4, 0.6, -4.9)
  group.rotation.x = Math.PI / 2 - 0.55
  content.add(group)
  const lines = [
    label(
      group,
      `${String(index + 1).padStart(2, '0')} / ${String(LAYER_NAMES.length).padStart(2, '0')}`,
      0.5,
      [0, 0, 0],
      { color: PALETTE.soft, weight: 500 },
    ),
    label(group, LAYER_NAMES[index] ?? '', 1.5, [0, 0, 0], { color: PALETTE.paper, weight: 700 }),
    label(group, `↓  ${nextName(index)}`, 0.5, [0, 0, 0], { color: PALETTE.soft, weight: 500 }),
  ]
  const [counter, name, next] = lines
  if (!counter || !name || !next) return
  next.mesh.position.set(next.mesh.scale.x / 2, 0, 0.45)
  counter.mesh.position.set(counter.mesh.scale.x / 2, 0, -1.55)
  name.mesh.position.set(name.mesh.scale.x / 2, 0, -0.5)
  for (const line of lines) {
    line.mesh.material.opacity = CAPTION_OPACITY
    line.mesh.material.depthWrite = false
    disposables.push(line.dispose)
  }
}

/**
 * Where the spine that links the layers runs: off the plate's front right corner, away from the
 * hero text and in front of the plates, so the stretch down to the next layer stays in view.
 */
const SPINE = { x: 6.9, z: 3.3 }
const PACKETS = 3
const PACKET_SECONDS = 2.4

/**
 * The layer's stop on a spine that runs down through every layer: a ring with the layer's number,
 * a bridge from the plate's edge to the ring, the cable down to the next layer's ring, and packets
 * that run down it. Each layer draws only its own stretch, so the stretches join into one line.
 */
export function spine(root: Object3D, index: number, disposables: (() => void)[]) {
  const ringGeometry = new TorusGeometry(0.34, 0.06, 8, 28)
  ringGeometry.rotateX(Math.PI / 2)
  disposables.push(() => ringGeometry.dispose())
  const ring = new Mesh(ringGeometry, MATS.glowCobalt)
  ring.position.set(SPINE.x, -0.25, SPINE.z)
  root.add(ring)
  block(root, MATS.periwinkle, [0.5, 0.12, 0.5], [SPINE.x, -0.31, SPINE.z], 'cylinder')
  block(
    root,
    MATS.rim,
    [SPINE.x - PLATE.width / 2, 0.1, 0.16],
    [(SPINE.x + PLATE.width / 2) / 2, -0.3, SPINE.z],
  )

  const cable = block(
    root,
    MATS.rim,
    [0.12, GAP - 0.6, 0.12],
    [SPINE.x, -GAP + 0.3, SPINE.z],
    'cylinder',
  )
  cable.renderOrder = -1

  const number = label(root, String(index + 1).padStart(2, '0'), 0.55, [0, 0, 0], {
    color: PALETTE.soft,
    weight: 700,
  })
  number.mesh.position.set(SPINE.x, -0.2, SPINE.z + 0.85)
  number.mesh.material.opacity = CAPTION_OPACITY + 0.2
  disposables.push(number.dispose)

  const packets = Array.from({ length: PACKETS }, () =>
    block(root, MATS.glow, [0.2, 0.2, 0.2], [SPINE.x, 0, SPINE.z], 'sphere'),
  )

  return (time: number) => {
    packets.forEach((packet, i) => {
      const k = loop(time + (i / PACKETS) * PACKET_SECONDS + index * 0.37, PACKET_SECONDS)
      packet.position.y = -0.3 - k * (GAP - 0.6)
    })
    ring.scale.setScalar(1 + 0.12 * Math.max(Math.sin(time * 2.4 - index), 0))
  }
}

/** Tab icon, reload button, loading bar, a toast, DevTools and a sticky note. */
const browser: Detail = (content, disposables) => {
  block(content, MATS.cobalt, [0.22, 0.05, 0.22], [-3.75, 0.43, -3.5], 'cylinder')
  const ringGeometry = new TorusGeometry(0.13, 0.035, 6, 20, Math.PI * 1.6)
  ringGeometry.rotateX(-Math.PI / 2)
  disposables.push(() => ringGeometry.dispose())
  const reload = new Mesh(ringGeometry, MATS.muted)
  reload.position.set(3.1, 0.44, -2.85)
  content.add(reload)
  const loading = block(content, MATS.cobalt, [1, 0.03, 0.06], [-5.4, 0.36, -2.55])

  const toast = new Group()
  content.add(toast)
  block(toast, MATS.night, [2.2, 0.14, 0.7], [0, 0, 0], 'rounded')
  block(toast, MATS.zoom, [0.18, 0.04, 0.18], [-0.8, 0.14, 0], 'cylinder')
  block(toast, MATS.muted, [1.1, 0.03, 0.1], [0.05, 0.14, -0.1])
  block(toast, MATS.muted, [0.8, 0.03, 0.1], [-0.1, 0.14, 0.12])

  const devtools = new Group()
  devtools.position.set(5.35, 0, -1.6)
  content.add(devtools)
  block(devtools, MATS.night, [2.0, 0.22, 3.6], [0, 0, 0], 'rounded')
  block(devtools, MATS.rim, [1.8, 0.03, 0.4], [0, 0.22, -1.5])
  const waterfall = [0.2, 0.5, 0.35, 0.8, 0.3, 0.6, 0.45].map((width, i) =>
    block(
      devtools,
      i % 3 === 0 ? MATS.cobalt : MATS.periwinkle,
      [width, 0.04, 0.16],
      [0, 0.22, -1.0 + i * 0.36],
    ),
  )

  block(content, MATS.lilac, [1.3, 0.04, 1.3], [-5.5, 0, 3.6])
  for (let i = 0; i < 3; i++)
    block(content, MATS.deep, [0.8 - i * 0.15, 0.03, 0.08], [-5.6, 0.04, 3.25 + i * 0.3])

  return ({ time }) => {
    reload.rotation.y = -time * 3
    const k = loop(time, 3.2)
    const width = Math.min(k * 1.4, 1) * 9
    loading.scale.x = Math.max(width, 0.001)
    loading.position.x = -5.4 + width / 2
    loading.visible = k < 0.85
    const slide = Math.min(Math.max(Math.sin(time * 0.6) * 2, -1), 1)
    toast.position.set(2.5, 0.35, 1.9 + (1 - Math.max(slide, 0)) * 0.6)
    toast.visible = slide > 0
    waterfall.forEach((bar, i) => {
      bar.position.x = -0.6 + ((time * 0.4 + i * 0.13) % 1) * 0.6
    })
  }
}

/** Minimap, status bar, a terminal, git history and a mug of coffee. */
const code: Detail = (content, disposables) => {
  boxes(
    content,
    MATS.muted,
    Array.from({ length: 14 }, (_, i) => [
      [0.25 + ((i * 37) % 5) * 0.06, 0.02, 0.06],
      [1.55, 0.31, -2.6 + i * 0.32],
    ]),
  )
  block(content, MATS.deep, [8.0, 0.03, 0.3], [-1.9, 0.3, 2.65])
  block(content, MATS.zoom, [0.12, 0.03, 0.12], [-5.6, 0.34, 2.65], 'cylinder')

  const terminal = new Group()
  terminal.position.set(3.4, 0, 0.9)
  content.add(terminal)
  block(terminal, MATS.night, [2.4, 0.2, 1.5], [0, 0, 0], 'rounded')
  const lines = [0, 1, 2].map((i) =>
    block(
      terminal,
      i === 2 ? MATS.zoom : MATS.muted,
      [0.9 - i * 0.2, 0.03, 0.1],
      [-0.4, 0.2, -0.45 + i * 0.3],
    ),
  )
  const prompt = block(terminal, MATS.paper, [0.1, 0.04, 0.16], [0.3, 0.2, 0.45])

  const commits = [-1.5, -0.6, 0.3, 1.2, 2.1]
  boxes(
    content,
    MATS.periwinkle,
    commits.map((x) => [
      [0.24, 0.12, 0.24],
      [x, 0, 3.85],
    ]),
    'cylinder',
  )
  block(content, MATS.muted, [3.6, 0.04, 0.06], [0.3, 0.05, 3.85])
  block(content, MATS.cobalt, [0.24, 0.12, 0.24], [0.75, 0, 4.25], 'cylinder')
  const branch = block(content, MATS.muted, [0.6, 0.04, 0.06], [0.5, 0.05, 4.05])
  branch.rotation.y = -0.6

  block(content, MATS.paper, [0.7, 0.75, 0.7], [-5.6, 0, 3.7], 'cylinder')
  block(content, MATS.night, [0.56, 0.02, 0.56], [-5.6, 0.75, 3.7], 'cylinder')
  const handleGeometry = new TorusGeometry(0.2, 0.06, 6, 14)
  disposables.push(() => handleGeometry.dispose())
  const handle = new Mesh(handleGeometry, MATS.paper)
  handle.position.set(-5.2, 0.4, 3.7)
  content.add(handle)
  const steam = [0, 1, 2].map((i) =>
    block(content, MATS.ink, [0.12, 0.12, 0.12], [-5.6 + (i - 1) * 0.12, 0.9, 3.7], 'sphere'),
  )

  return ({ time }) => {
    const shown = Math.floor(time * 1.5) % 4
    lines.forEach((line, i) => {
      line.visible = i < shown
    })
    prompt.visible = Math.floor(time * 2.5) % 2 === 0
    steam.forEach((puff, i) => {
      const k = loop(time + i * 0.6, 1.8)
      puff.position.y = 0.85 + k * 0.9
      puff.position.x = -5.6 + Math.sin(time * 2 + i) * 0.1
      puff.scale.setScalar(0.12 * Math.sin(k * Math.PI) + 0.001)
    })
  }
}

/** Wi-Fi waves, a firewall, a phone and a satellite around the globe. */
const network: Detail = (content, disposables) => {
  const arcs = [0.35, 0.6, 0.85].map((radius) => {
    const geometry = new TorusGeometry(radius, 0.04, 6, 20, Math.PI / 2)
    geometry.rotateZ(Math.PI / 4)
    disposables.push(() => geometry.dispose())
    const arc = new Mesh(geometry, MATS.glow)
    arc.position.set(0.2, 0.9, -2.8)
    content.add(arc)
    return arc
  })

  const bricks: [number[], number[]][] = []
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      bricks.push([
        [0.42, 0.24, 0.3],
        [-2.65 + col * 0.46 + (row % 2) * 0.23, row * 0.26, -3.7],
      ])
    }
  }
  boxes(content, toon('#b65a4c'), bricks)

  const phone = new Group()
  phone.position.set(2.6, 0, 0.6)
  phone.rotation.x = -0.35
  content.add(phone)
  block(phone, MATS.night, [0.7, 1.3, 0.1], [0, 0, 0], 'rounded')
  const phoneScreen = block(phone, MATS.glowCobalt, [0.58, 1.1, 0.02], [0, 0.1, 0.06])

  const orbit = new Group()
  orbit.position.set(4.3, 1.6, -2.4)
  orbit.rotation.x = 0.4
  content.add(orbit)
  const satellite = new Group()
  satellite.position.x = 1.7
  orbit.add(satellite)
  block(satellite, MATS.metal, [0.22, 0.22, 0.22], [0, -0.11, 0])
  block(satellite, MATS.deep, [0.7, 0.02, 0.2], [0, 0, 0])

  return ({ time }) => {
    const wave = Math.floor(time * 3) % 4
    arcs.forEach((arc, i) => {
      arc.visible = i < wave
    })
    orbit.rotation.y = time * 0.8
    phoneScreen.visible = Math.floor(time * 0.7) % 3 !== 2
  }
}

/** Heap blocks that come and go, a pointer from the stack into the heap, and a page table. */
const memory: Detail = (content, disposables) => {
  const heapCount = 12
  const heapMaterial = toon(PALETTE.paper)
  disposables.push(() => heapMaterial.dispose())
  const heap = new InstancedMesh(SHAPES.rounded, heapMaterial, heapCount)
  const widths = [0.9, 0.5, 0.7, 0.4, 1.0, 0.6, 0.5, 0.8, 0.4, 0.7, 0.6, 0.5]
  let x = -5.8
  widths.forEach((width, i) => {
    setInstance(heap, i, [width, 0.25, 0.7], [x + width / 2, 0, 3.4])
    x += width + 0.08
  })
  content.add(heap)
  const curve = new CatmullRomCurve3([
    new Vector3(3.0, 1.0, 0.2),
    new Vector3(1.6, 1.6, 1.8),
    new Vector3(-1.0, 0.5, 3.3),
  ])
  const tubeGeometry = new TubeGeometry(curve, 24, 0.04, 6)
  disposables.push(() => tubeGeometry.dispose())
  content.add(new Mesh(tubeGeometry, MATS.glow))
  block(content, MATS.glow, [0.22, 0.22, 0.22], [-1.0, 0.4, 3.3], 'sphere')

  const table = Array.from({ length: 12 }, (_, i) =>
    block(
      content,
      MATS.rim,
      [0.3, 0.06, 0.3],
      [2.2 + (i % 4) * 0.36, 0, 3.4 + Math.floor(i / 4) * 0.36],
    ),
  )
  const tint = new Color()

  return ({ time }) => {
    const step = Math.floor(time * 1.3)
    for (let i = 0; i < heapCount; i++) {
      const used = (i * 7 + step) % 5 < 3
      heap.setColorAt(i, tint.set(used ? PALETTE.periwinkle : PALETTE.dusk))
    }
    if (heap.instanceColor) heap.instanceColor.needsUpdate = true
    table.forEach((cell, i) => {
      cell.material = i === step % table.length ? MATS.glowCobalt : MATS.rim
    })
  }
}

/** A graphics card, an SSD, the power connector, mounting screws and jumper pins. */
const board: Detail = (content) => {
  const gpu = new Group()
  gpu.position.set(0.9, 0.1, 3.0)
  content.add(gpu)
  block(gpu, MATS.night, [3.4, 0.5, 1.3], [0, 0, 0], 'rounded')
  block(gpu, MATS.gold, [1.8, 0.06, 0.1], [0.2, 0, -0.7])
  const fans = [-0.8, 0.8].map((fx) => {
    const fan = new Group()
    fan.position.set(fx, 0.52, 0)
    gpu.add(fan)
    for (let i = 0; i < 5; i++) {
      const blade = block(fan, MATS.muted, [0.45, 0.03, 0.14], [0, 0, 0])
      blade.position.set(
        Math.cos((i / 5) * Math.PI * 2) * 0.25,
        0,
        Math.sin((i / 5) * Math.PI * 2) * 0.25,
      )
      blade.rotation.y = -(i / 5) * Math.PI * 2
    }
    return fan
  })

  block(content, MATS.night, [1.2, 0.14, 1.8], [-5.2, 0.1, -0.6], 'rounded')
  const ssdLed = block(content, MATS.glow, [0.1, 0.04, 0.1], [-5.6, 0.24, 0.1])

  block(content, MATS.paper, [1.0, 0.35, 0.4], [5.5, 0.1, -2.4], 'rounded')
  boxes(
    content,
    toon('#e2b65a'),
    [0, 1, 2, 3, 4, 5].map((i) => [
      [0.06, 0.06, 1.2],
      [5.15 + i * 0.14, 0.32, -3.15],
    ]),
  )
  boxes(
    content,
    MATS.metal,
    [
      [-5.8, -3.8],
      [5.8, -3.8],
      [-5.8, 3.8],
      [5.8, 3.8],
    ].map(([sx, sz]) => [
      [0.3, 0.08, 0.3],
      [sx ?? 0, 0.1, sz ?? 0],
    ]),
    'cylinder',
  )
  boxes(
    content,
    MATS.muted,
    [0, 1, 2].map((i) => [
      [0.06, 0.3, 0.06],
      [-3.1 + i * 0.16, 0.1, 0.6],
    ]),
  )
  block(content, MATS.cobalt, [0.36, 0.18, 0.12], [-3.02, 0.3, 0.6], 'rounded')

  return ({ time }) => {
    for (const fan of fans) fan.rotation.y = time * 9
    ssdLed.visible = Math.sin(time * 13) + Math.sin(time * 5.3) > 0.4
  }
}

/** A wafer, a scrolling clock signal, a magnifying glass over the transistor and a scale bar. */
const silicon: Detail = (content, disposables) => {
  block(content, MATS.metal, [1.8, 0.06, 1.8], [-5.3, 0, 3.6], 'cylinder')
  boxes(
    content,
    MATS.deep,
    Array.from({ length: 9 }, (_, i) => [
      [0.36, 0.02, 0.36],
      [-5.7 + (i % 3) * 0.4, 0.06, 3.2 + Math.floor(i / 3) * 0.4],
    ]),
  )

  const segments = 16
  const clock = new InstancedMesh(SHAPES.box, MATS.glowCobalt, segments * 2)
  content.add(clock)

  const lens = new Group()
  content.add(lens)
  const rimGeometry = new TorusGeometry(0.9, 0.08, 8, 32)
  rimGeometry.rotateX(Math.PI / 2)
  const glassMaterial = new MeshBasicMaterial({
    color: PALETTE.soft,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  })
  disposables.push(
    () => rimGeometry.dispose(),
    () => glassMaterial.dispose(),
  )
  lens.add(new Mesh(rimGeometry, MATS.metal))
  const glass = new Mesh(SHAPES.cylinder, glassMaterial)
  glass.scale.set(1.8, 0.02, 1.8)
  lens.add(glass)
  const handle = block(lens, MATS.night, [0.16, 1.1, 0.16], [0, 0, 0], 'cylinder')
  handle.rotation.z = Math.PI / 2.6
  handle.position.set(1.25, -0.35, 0.3)

  block(content, MATS.soft, [1.2, 0.03, 0.06], [3.6, 0, 0.6])
  const scale = label(content, '5 nm', 0.3, [3.6, 0.05, 0.9], { color: PALETTE.soft })
  disposables.push(scale.dispose)

  return ({ time }) => {
    const offset = (time * 0.8) % 1
    for (let i = 0; i < segments; i++) {
      const high = i % 2 === 0
      const xStart = -2.2 + (i + offset) * 0.3 - 0.3
      setInstance(clock, i * 2, [0.3, 0.04, 0.05], [xStart + 0.15, 0.02, high ? 3.6 : 4.0])
      setInstance(clock, i * 2 + 1, [0.05, 0.04, 0.45], [xStart + 0.3, 0.02, 3.8])
    }
    lens.position.set(4.2 + Math.sin(time * 0.7) * 0.3, 2.6 + Math.sin(time * 1.3) * 0.12, -1.8)
  }
}

export const DETAILS: Detail[] = [browser, code, network, memory, board, silicon]
