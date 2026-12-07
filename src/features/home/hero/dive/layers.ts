import {
  CatmullRomCurve3,
  Color,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Shape,
  TubeGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { PALETTE, toon } from '@/lib/scene/materials'
import { seededRandom } from '@/lib/scene/Stage'
import { caption, DETAILS, spine } from './details'
import { block, boxes, canvasPanel, label, MATS, SHAPES, setInstance } from './kit'

/** Vertical distance between two layers. */
export const GAP = 6
export const PLATE = { width: 13, depth: 9 }
/** Where the robot stands on every layer, kept clear of the layer's own objects. */
export const ROBOT_SPOT = new Vector3(4.4, 0, 2.6)
/** How far a layer's lid swings open, in radians. */
const LID_ANGLE = 1.9

type Hinge = 'back' | 'left' | 'right' | 'none'

export type Tick = {
  time: number
  dt: number
  /** 1 while the camera rests on this layer, falling to 0 a layer away. */
  focus: number
  /** The pointer on this layer, in the layer's own space, or null while it is elsewhere. */
  pointer: Vector3 | null
}

export type Layer = {
  name: string
  root: Group
  /** Holds everything that swings up with the lid; points on the layer are in its space. */
  content: Group
  /** Objects that answer a press, each the top of the meshes a ray can hit. */
  targets: Object3D[]
  open(amount: number): void
  update(tick: Tick): void
  /** Answers a press on one of `targets` at `point`, in the content's space. */
  press(target: Object3D, point: Vector3, time: number): void
  dispose(): void
}

const easeOutBack = (k: number) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)

/** Grows objects back from nothing with an overshoot, each after its own delay. */
class Pops {
  private readonly items: { object: Object3D; base: Vector3; at: number }[] = []

  pop(object: Object3D, at: number) {
    const known = this.items.find((item) => item.object === object)
    if (known) known.at = at
    else this.items.push({ object, base: object.scale.clone(), at })
  }

  update(time: number) {
    for (const item of this.items) {
      const k = clamp01((time - item.at) / 0.45)
      item.object.scale.copy(item.base).multiplyScalar(Math.max(easeOutBack(k), 0.001))
    }
  }
}

type Built = {
  root: Group
  content: Group
  disposables: (() => void)[]
  open(amount: number): void
}

/** A plate on its own hinge, with knuckles along the hinged edge so it reads as a lid. */
function shell(index: number, hinge: Hinge, tone: Material): Built {
  const root = new Group()
  root.position.y = -index * GAP
  const pivot = new Group()
  const content = new Group()
  root.add(pivot)
  pivot.add(content)
  const halfW = PLATE.width / 2
  const halfD = PLATE.depth / 2
  if (hinge === 'back') {
    pivot.position.z = -halfD
    content.position.z = halfD
  } else if (hinge === 'left') {
    pivot.position.x = -halfW
    content.position.x = halfW
  } else if (hinge === 'right') {
    pivot.position.x = halfW
    content.position.x = -halfW
  }

  const slabGeometry = new RoundedBoxGeometry(PLATE.width, 0.5, PLATE.depth, 3, 0.18)
  const slab = new Mesh(slabGeometry, tone)
  slab.position.y = -0.25
  content.add(slab)
  const lipGeometry = new RoundedBoxGeometry(PLATE.width - 0.5, 0.06, PLATE.depth - 0.5, 2, 0.03)
  const lip = new Mesh(lipGeometry, MATS.rim)
  lip.position.y = -0.02
  content.add(lip)

  if (hinge !== 'none') {
    const along = hinge === 'back'
    for (const offset of [-0.32, 0, 0.32]) {
      const knuckle = new Mesh(SHAPES.cylinder, MATS.metal)
      knuckle.scale.set(0.3, 1.4, 0.3)
      if (along) {
        knuckle.rotation.z = Math.PI / 2
        knuckle.position.set(offset * PLATE.width, -0.25, -halfD - 0.05)
      } else {
        knuckle.rotation.x = Math.PI / 2
        knuckle.position.set(
          (hinge === 'left' ? -1 : 1) * (halfW + 0.05),
          -0.25,
          offset * PLATE.depth,
        )
      }
      content.add(knuckle)
    }
  }

  return {
    root,
    content,
    disposables: [() => slabGeometry.dispose(), () => lipGeometry.dispose()],
    open(amount) {
      const angle = amount * LID_ANGLE
      if (hinge === 'back') pivot.rotation.x = -angle
      else if (hinge === 'left') pivot.rotation.z = angle
      else if (hinge === 'right') pivot.rotation.z = -angle
    },
  }
}

/** Marks a group as one press target. */
function target<T extends Object3D>(object: T, name: string): T {
  object.name = name
  return object
}

function finish(
  name: string,
  built: Built,
  targets: Object3D[],
  update: (tick: Tick) => void,
  press: Layer['press'],
): Layer {
  return {
    name,
    root: built.root,
    content: built.content,
    targets,
    open: built.open,
    update,
    press,
    dispose: () => {
      for (const fn of built.disposables) fn()
    },
  }
}

/** The browser: window chrome, tabs, an address bar and a page with a cursor moving over it. */
function browserLayer(index: number): Layer {
  const built = shell(index, 'back', MATS.plate)
  const { content } = built
  const pops = new Pops()
  const win = new Group()
  win.position.set(-0.9, 0, -0.5)
  content.add(win)

  block(win, MATS.lilac, [9.4, 0.3, 6.8], [0, 0, 0], 'rounded')
  block(win, MATS.ink, [9.1, 0.05, 1.05], [0, 0.3, -2.75])
  const lights = [MATS.close, MATS.minimize, MATS.zoom].map((material, i) =>
    target(
      block(win, material, [0.3, 0.12, 0.3], [-4.15 + i * 0.42, 0.33, -3.0], 'cylinder'),
      `light-${i}`,
    ),
  )
  const tabs = [0, 1, 2].map((i) =>
    block(
      win,
      i === 0 ? MATS.paper : MATS.soft,
      [1.7, 0.1, 0.5],
      [-2.2 + i * 1.85, 0.33, -3.0],
      'rounded',
    ),
  )
  block(win, MATS.paper, [7.8, 0.08, 0.5], [0.4, 0.33, -2.35], 'rounded')
  block(win, MATS.muted, [0.2, 0.18, 0.16], [-3.2, 0.38, -2.35], 'rounded')
  const url = label(win, 'boylin0.github.io', 0.34, [-1.65, 0.43, -2.35], { color: PALETTE.navy })
  built.disposables.push(url.dispose)

  const page = new Group()
  page.position.y = 0.3
  win.add(page)
  block(page, MATS.paper, [9.1, 0.04, 4.9], [0, 0, 0.55])
  const parts = [
    block(page, MATS.soft, [8.7, 0.06, 0.42], [0, 0.04, -1.55]),
    block(page, MATS.periwinkle, [3.7, 0.08, 2.7], [-2.4, 0.04, 0.45], 'rounded'),
    block(page, MATS.rim, [3.9, 0.08, 0.34], [2.0, 0.04, -0.85]),
    ...[2.9, 3.6, 3.2, 2.4].map((width, i) =>
      block(page, MATS.muted, [width, 0.05, 0.15], [0.2 + width / 2, 0.04, -0.3 + i * 0.36]),
    ),
  ]
  const sun = block(page, MATS.paper, [0.7, 0.05, 0.7], [-3.4, 0.12, -0.2], 'cylinder')
  const hills = [-2.6, -1.6].map((x, i) => {
    const hill = block(
      page,
      MATS.deep,
      [1.6 - i * 0.3, 0.5, 1.6 - i * 0.3],
      [x, 0.12, 1.1],
      'pyramid',
    )
    hill.rotation.y = Math.PI / 4
    return hill
  })
  for (let i = 0; i < 3; i++)
    block(page, MATS.paper, [0.38, 0.05, 0.12], [2.6 + i * 0.6, 0.1, -1.55])
  const cta = target(block(page, MATS.cobalt, [1.8, 0.2, 0.55], [1.2, 0.04, 1.4], 'rounded'), 'cta')
  const ctaText = block(page, MATS.paper, [1.0, 0.04, 0.12], [1.2, 0.24, 1.4])
  block(page, MATS.soft, [0.14, 0.04, 4.5], [4.35, 0.04, 0.55])
  const thumb = block(page, MATS.muted, [0.16, 0.08, 1.2], [4.35, 0.04, -0.6], 'rounded')
  parts.push(sun, ...hills, cta, ctaText)

  const arrow = new Shape()
  arrow.moveTo(0, 0)
  arrow.lineTo(0, -1)
  arrow.lineTo(0.26, -0.76)
  arrow.lineTo(0.46, -1.16)
  arrow.lineTo(0.6, -1.08)
  arrow.lineTo(0.4, -0.7)
  arrow.lineTo(0.72, -0.68)
  arrow.closePath()
  const arrowGeometry = new ExtrudeGeometry(arrow, { depth: 0.12, bevelEnabled: false })
  arrowGeometry.rotateX(-Math.PI / 2)
  built.disposables.push(() => arrowGeometry.dispose())
  const cursor = new Group()
  const arrowMesh = new Mesh(arrowGeometry, MATS.paper)
  arrowMesh.scale.setScalar(0.8)
  cursor.add(arrowMesh)
  const outline = new Mesh(arrowGeometry, MATS.night)
  outline.scale.setScalar(0.92)
  outline.position.set(-0.05, -0.06, 0.06)
  cursor.add(outline)
  cursor.position.set(1.6, 1.0, 1.2)
  content.add(cursor)

  const cursorGoal = new Vector3(1.6, 1.0, 1.2)
  let minimizedAt = Number.NEGATIVE_INFINITY

  return finish(
    'browser',
    built,
    [cta, ...lights, win],
    ({ time, dt, pointer }) => {
      if (pointer) cursorGoal.set(pointer.x, 1.0, pointer.z)
      else cursorGoal.set(1.4 + Math.sin(time * 0.7) * 2.2, 1.0, 0.6 + Math.sin(time * 1.1) * 1.4)
      cursor.position.lerp(cursorGoal, 1 - Math.exp(-dt * 10))
      cursor.position.y = 1.0 + Math.sin(time * 3) * 0.08
      thumb.position.z = -0.6 + (Math.sin(time * 0.5) * 0.5 + 0.5) * 2.3
      const tabPulse = Math.floor(time / 2.5) % 3
      tabs.forEach((tab, i) => {
        tab.position.y = 0.33 + 0.05 + (i === tabPulse ? 0.06 : 0)
      })
      const away = clamp01(1 - Math.abs(time - minimizedAt - 0.6) / 0.6)
      win.scale.setScalar(1 - away * 0.25)
      pops.update(time)
    },
    (hit, _point, time) => {
      if (hit === cta || hit === win) {
        parts.forEach((part, i) => {
          pops.pop(part, time + i * 0.05)
        })
      } else if (hit.name === 'light-0' || hit.name === 'light-1') {
        minimizedAt = time
      } else if (hit.name === 'light-2') {
        pops.pop(page, time)
      }
    },
  )
}

const CODE_COLORS = [
  PALETTE.periwinkle,
  PALETTE.paper,
  '#ffbd2e',
  '#7ee2a8',
  PALETTE.lilac,
  '#ff8f87',
]
/** Indent, then [width, color] tokens, for a few lines of HTML and script. */
const CODE: [number, [number, number][]][] = [
  [
    0,
    [
      [0.5, 0],
      [1.4, 4],
      [0.4, 0],
    ],
  ],
  [
    1,
    [
      [0.5, 0],
      [0.8, 4],
      [1.6, 2],
    ],
  ],
  [
    2,
    [
      [0.6, 0],
      [2.2, 1],
    ],
  ],
  [
    2,
    [
      [0.5, 0],
      [0.7, 4],
      [1.2, 2],
      [1.1, 1],
    ],
  ],
  [1, [[0.6, 0]]],
  [
    1,
    [
      [0.7, 5],
      [1.6, 3],
      [0.3, 1],
    ],
  ],
  [
    2,
    [
      [0.6, 5],
      [0.9, 1],
      [1.8, 2],
    ],
  ],
  [
    2,
    [
      [1.3, 1],
      [0.4, 5],
      [1.0, 3],
    ],
  ],
  [1, [[0.3, 1]]],
  [0, [[0.6, 0]]],
]

/** The code: an editor typing HTML and script beside the DOM tree it builds. */
function codeLayer(index: number): Layer {
  const built = shell(index, 'left', MATS.plate)
  const { content } = built
  const pops = new Pops()
  const editor = target(new Group(), 'editor')
  editor.position.set(-1.9, 0, -0.4)
  content.add(editor)
  block(editor, MATS.night, [8.2, 0.3, 6.6], [0, 0, 0], 'rounded')
  block(editor, MATS.rim, [8.0, 0.04, 0.7], [0, 0.3, -2.85])
  block(editor, MATS.plate, [1.9, 0.06, 0.5], [-2.85, 0.32, -2.85], 'rounded')
  const file = label(editor, 'index.html', 0.3, [-2.85, 0.4, -2.85], { color: PALETTE.ink })
  built.disposables.push(file.dispose)
  block(editor, MATS.rim, [0.7, 0.03, 5.6], [-3.6, 0.3, 0.35])
  boxes(
    editor,
    MATS.muted,
    CODE.map((_, i) => [
      [0.24, 0.03, 0.12],
      [-3.6, 0.33, -2.1 + i * 0.5],
    ]),
  )

  const tokens: { line: number; x: number; width: number; color: number; start: number }[] = []
  let cursor = 0
  CODE.forEach(([indent, parts], line) => {
    let x = -3.0 + indent * 0.45
    for (const [width, color] of parts) {
      tokens.push({ line, x, width, color, start: cursor })
      cursor += width
      x += width + 0.12
    }
    cursor += 0.6
  })
  const typingLength = cursor
  const codeMesh = new InstancedMesh(SHAPES.box, new MeshBasicMaterial(), tokens.length)
  const tint = new Color()
  tokens.forEach((token, i) => {
    codeMesh.setColorAt(i, tint.set(CODE_COLORS[token.color] ?? PALETTE.paper))
  })
  editor.add(codeMesh)
  built.disposables.push(() => (codeMesh.material as Material).dispose())
  const caret = block(editor, MATS.paper, [0.07, 0.05, 0.3], [0, 0.32, 0])
  let typingFrom = 0

  const tree = target(new Group(), 'tree')
  tree.position.set(4.0, 0, -1.4)
  content.add(tree)
  const nodes = [
    [0, -2.4, 'cobalt'],
    [-1.1, -0.9, 'periwinkle'],
    [1.1, -0.9, 'periwinkle'],
    [-1.6, 0.6, 'soft'],
    [-0.6, 0.6, 'soft'],
    [0.6, 0.6, 'soft'],
    [1.6, 0.6, 'soft'],
  ] as const
  const links = [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 5],
    [2, 6],
  ] as const
  const nodeMeshes: Object3D[] = nodes.map(([x, z, tone]) =>
    block(tree, MATS[tone], [0.8, 0.4, 0.5], [x, 0, z], 'rounded'),
  )
  for (const [from, to] of links) {
    const a = nodes[from]
    const b = nodes[to]
    if (!a || !b) continue
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const link = block(
      tree,
      MATS.muted,
      [0.06, 0.06, length],
      [(a[0] + b[0]) / 2, 0.12, (a[1] + b[1]) / 2],
    )
    link.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1])
  }

  const glyphs = ['</>', '{ }', '( )', '=>'].map((text, i) => {
    const glyph = label(content, text, 0.7, [-1.4 + i * 1.9, 2.0, -3.6 + (i % 2) * 0.6], {
      color: PALETTE.soft,
      weight: 700,
    })
    glyph.mesh.rotation.x = Math.PI / 4
    built.disposables.push(glyph.dispose)
    return glyph.mesh
  })

  return finish(
    'code',
    built,
    [...nodeMeshes, editor, tree],
    ({ time }) => {
      const typed = ((time - typingFrom) * 3.2) % (typingLength + 4)
      let caretAt: [number, number] = [-3.0, -2.1]
      tokens.forEach((token, i) => {
        const shown = clamp01((typed - token.start) / token.width) * token.width
        const z = -2.1 + token.line * 0.5
        setInstance(
          codeMesh,
          i,
          [Math.max(shown, 0.001), 0.04, 0.16],
          [token.x + shown / 2, 0.31, z],
        )
        if (shown > 0) caretAt = [token.x + shown + 0.1, z]
      })
      caret.position.set(caretAt[0], 0.34, caretAt[1])
      caret.visible = Math.floor(time * 2.4) % 2 === 0
      glyphs.forEach((glyph, i) => {
        glyph.position.y = 2.0 + Math.sin(time * 1.3 + i * 1.7) * 0.3
      })
      pops.update(time)
    },
    (hit, _point, time) => {
      if (hit === editor) {
        typingFrom = time
        return
      }
      const at = Math.max(nodeMeshes.indexOf(hit), 0)
      nodeMeshes.forEach((node, i) => {
        if (i >= at) pops.pop(node, time + (i - at) * 0.08)
      })
    },
  )
}

/** The network: a server rack, a router, a client and the internet, with packets on cables. */
function networkLayer(index: number): Layer {
  const built = shell(index, 'right', MATS.plate)
  const { content } = built
  const pops = new Pops()

  const rack = target(new Group(), 'rack')
  rack.position.set(-4.6, 0, 1.3)
  content.add(rack)
  block(rack, MATS.night, [2.2, 3.4, 1.6], [0, 0, 0], 'rounded')
  boxes(
    rack,
    MATS.rim,
    [0, 1, 2, 3, 4].map((i) => [
      [1.9, 0.5, 0.06],
      [0, 0.3 + i * 0.6, 0.8],
    ]),
  )
  boxes(
    rack,
    MATS.muted,
    [0, 1, 2, 3, 4].flatMap((i) =>
      [0, 1, 2, 3, 4, 5].map((j) => [
        [0.05, 0.3, 0.04],
        [-0.15 + j * 0.12, 0.4 + i * 0.6, 0.84],
      ]),
    ),
  )
  const ledCount = 5 * 3
  const leds = new InstancedMesh(SHAPES.box, new MeshBasicMaterial(), ledCount)
  for (let i = 0; i < ledCount; i++) {
    setInstance(
      leds,
      i,
      [0.12, 0.08, 0.04],
      [-0.75 + (i % 3) * 0.2, 0.5 + Math.floor(i / 3) * 0.6, 0.85],
    )
  }
  rack.add(leds)
  built.disposables.push(() => (leds.material as Material).dispose())

  const router = target(new Group(), 'router')
  router.position.set(0.2, 0, -2.8)
  content.add(router)
  block(router, MATS.deep, [1.9, 0.45, 1.1], [0, 0, 0], 'rounded')
  for (const x of [-0.65, 0.65]) {
    const antenna = block(router, MATS.metal, [0.09, 1.3, 0.09], [x, 0.4, -0.4], 'cylinder')
    antenna.rotation.z = x * 0.25
  }
  const routerLeds = [0, 1, 2, 3].map((i) =>
    block(router, MATS.glow, [0.1, 0.05, 0.05], [-0.45 + i * 0.3, 0.2, 0.56]),
  )

  const globe = target(new Group(), 'globe')
  globe.position.set(4.3, 0, -2.4)
  content.add(globe)
  block(globe, MATS.metal, [0.5, 0.7, 0.5], [0, 0, 0], 'cylinder')
  block(globe, MATS.cobalt, [1.7, 1.7, 1.7], [0, 0.75, 0], 'sphere')
  const wireGeometry = new IcosahedronGeometry(1.15, 1)
  const wireMaterial = new MeshBasicMaterial({ color: PALETTE.soft, wireframe: true })
  const wire = new Mesh(wireGeometry, wireMaterial)
  wire.position.y = 1.6
  globe.add(wire)
  built.disposables.push(
    () => wireGeometry.dispose(),
    () => wireMaterial.dispose(),
  )

  const laptop = target(new Group(), 'laptop')
  laptop.position.set(-0.4, 0, 1.6)
  content.add(laptop)
  block(laptop, MATS.lilac, [2.4, 0.12, 1.5], [0, 0, 0], 'rounded')
  boxes(
    laptop,
    MATS.muted,
    [0, 1, 2].flatMap((row) =>
      [0, 1, 2, 3, 4, 5, 6].map((col) => [
        [0.22, 0.03, 0.2],
        [-0.85 + col * 0.28, 0.12, -0.45 + row * 0.27],
      ]),
    ),
  )
  const lid = new Group()
  lid.position.set(0, 0.12, -0.72)
  lid.rotation.x = -0.25
  laptop.add(lid)
  block(lid, MATS.lilac, [2.4, 1.5, 0.08], [0, 0, 0], 'rounded')
  const screen = block(lid, MATS.glowCobalt, [2.15, 1.25, 0.02], [0, 0.12, 0.05])

  const routes = [
    [
      rack.position.clone().add(new Vector3(1.1, 0.25, 0.3)),
      new Vector3(-2, 0.8, -1.6),
      new Vector3(-0.7, 0.25, -2.6),
    ],
    [new Vector3(1.1, 0.25, -2.7), new Vector3(2.6, 1.0, -2.2), new Vector3(3.6, 0.25, -2.4)],
    [new Vector3(0.2, 0.25, -2.2), new Vector3(0.4, 0.6, -0.4), new Vector3(-0.4, 0.25, 0.9)],
  ].map((points) => new CatmullRomCurve3(points))
  for (const curve of routes) {
    const geometry = new TubeGeometry(curve, 24, 0.06, 6)
    content.add(new Mesh(geometry, MATS.periwinkle))
    built.disposables.push(() => geometry.dispose())
  }
  const packetCount = 18
  const packets = Array.from({ length: packetCount }, (_, i) => ({
    mesh: block(content, MATS.glow, [0.22, 0.22, 0.22], [0, 0, 0], 'rounded'),
    route: i % routes.length,
    t: ((i / packetCount) * 3) % 1,
    speed: 0.25 + (i % 4) * 0.06,
    burst: 0,
  }))
  const random = seededRandom(index + 11)
  let ledsAt = 0

  return finish(
    'network',
    built,
    [rack, router, globe, laptop],
    ({ time, dt }) => {
      for (const packet of packets) {
        packet.burst = Math.max(packet.burst - dt, 0)
        packet.t = (packet.t + dt * packet.speed * (1 + packet.burst * 4)) % 1
        const curve = routes[packet.route]
        if (curve) packet.mesh.position.copy(curve.getPointAt(packet.t))
        packet.mesh.position.y += 0.05
        packet.mesh.rotation.y = time * 2
      }
      wire.rotation.y = time * 0.4
      wire.rotation.x = Math.sin(time * 0.3) * 0.2
      if (time - ledsAt > 0.12) {
        ledsAt = time
        const color = new Color()
        for (let i = 0; i < ledCount; i++) {
          const on = random() > 0.35
          leds.setColorAt(
            i,
            color.set(on ? (i % 3 === 0 ? '#7ee2a8' : PALETTE.soft) : PALETTE.mask),
          )
        }
        if (leds.instanceColor) leds.instanceColor.needsUpdate = true
        routerLeds.forEach((led, i) => {
          led.visible = random() > 0.3 || i === 0
        })
      }
      screen.scale.y = 1.25 * (0.97 + Math.sin(time * 6) * 0.03)
      pops.update(time)
    },
    (hit, _point, time) => {
      pops.pop(hit, time)
      const route = hit === rack ? 0 : hit === globe ? 1 : hit === laptop ? 2 : -1
      for (const packet of packets) {
        if (route < 0 || packet.route === route) packet.burst = 1.2
      }
    },
  )
}

const HEX_COLUMNS = 16
const HEX_ROWS = 8

/** Memory: a hex dump with one byte that holds a score, a call stack and a process monitor. */
function memoryLayer(index: number): Layer {
  const built = shell(index, 'back', MATS.plate)
  const { content } = built
  const pops = new Pops()
  const random = seededRandom(index + 3)

  const dump = target(new Group(), 'dump')
  dump.position.set(-1.8, 0, -0.6)
  content.add(dump)
  block(dump, MATS.night, [8.6, 0.3, 4.8], [0, 0, 0], 'rounded')
  const panel = canvasPanel(dump, 8.2, 4.4, 1024)
  panel.mesh.position.y = 0.32
  built.disposables.push(panel.dispose)
  const bytes = Array.from({ length: HEX_COLUMNS * HEX_ROWS }, () => Math.floor(random() * 256))
  const scoreAt = 3 * HEX_COLUMNS + 9
  bytes[scoreAt] = 0x2a
  const edited = new Set<number>()
  let hovered = -1

  const draw = () => {
    const { context, canvas } = panel
    const w = canvas.width
    const h = canvas.height
    context.clearRect(0, 0, w, h)
    const left = w * 0.12
    const cellW = (w - left) / HEX_COLUMNS
    const cellH = h / HEX_ROWS
    context.font = `600 ${Math.round(cellH * 0.48)}px ui-monospace, "SFMono-Regular", Menlo, monospace`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    for (let row = 0; row < HEX_ROWS; row++) {
      context.fillStyle = PALETTE.muted
      context.fillText(`${(row * 16).toString(16).padStart(4, '0')}`, left / 2, (row + 0.5) * cellH)
      for (let col = 0; col < HEX_COLUMNS; col++) {
        const i = row * HEX_COLUMNS + col
        const x = left + col * cellW
        const y = row * cellH
        const special = edited.has(i)
        if (i === hovered || special || i === scoreAt) {
          context.fillStyle = special ? PALETTE.cobalt : i === hovered ? PALETTE.dusk : PALETTE.mask
          context.beginPath()
          context.roundRect(x + 3, y + 4, cellW - 6, cellH - 8, 8)
          context.fill()
        }
        context.fillStyle = special ? PALETTE.paper : i === scoreAt ? '#ffbd2e' : PALETTE.soft
        context.fillText(
          (bytes[i] ?? 0).toString(16).toUpperCase().padStart(2, '0'),
          x + cellW / 2,
          y + cellH / 2,
        )
      }
    }
    panel.texture.needsUpdate = true
  }
  draw()

  const cellAt = (point: Vector3) => {
    const u = (point.x - dump.position.x + 4.1) / 8.2
    const v = (point.z - dump.position.z + 2.2) / 4.4
    const col = Math.floor(((u - 0.12) / 0.88) * HEX_COLUMNS)
    const row = Math.floor(v * HEX_ROWS)
    if (col < 0 || col >= HEX_COLUMNS || row < 0 || row >= HEX_ROWS) return -1
    return row * HEX_COLUMNS + col
  }

  const monitor = target(new Group(), 'monitor')
  monitor.position.set(4.2, 0, -2.6)
  content.add(monitor)
  block(monitor, MATS.night, [3.4, 0.2, 2.2], [0, 0, 0], 'rounded')
  const bars = [0, 1, 2, 3, 4, 5].map((i) =>
    block(
      monitor,
      i % 2 ? MATS.periwinkle : MATS.soft,
      [0.36, 1, 0.36],
      [-1.25 + i * 0.5, 0.2, 0.3],
      'rounded',
    ),
  )

  const stack = target(new Group(), 'stack')
  stack.position.set(4.0, 0, 0.2)
  content.add(stack)
  block(stack, MATS.rim, [2.4, 0.12, 1.3], [0, 0, 0], 'rounded')
  const frames = [0, 1, 2, 3, 4].map((i) =>
    block(
      stack,
      [MATS.lilac, MATS.soft, MATS.periwinkle][i % 3] ?? MATS.soft,
      [2.0 - i * 0.12, 0.28, 1.0],
      [0, 0.12 + i * 0.32, 0],
      'rounded',
    ),
  )
  let drawnAt = 0

  return finish(
    'memory',
    built,
    [dump, monitor, stack],
    ({ time, pointer }) => {
      const nextHover = pointer ? cellAt(pointer) : -1
      let dirty = nextHover !== hovered
      hovered = nextHover
      if (time - drawnAt > 0.25) {
        drawnAt = time
        for (let k = 0; k < 3; k++) {
          const i = Math.floor(random() * bytes.length)
          if (i !== scoreAt && !edited.has(i)) bytes[i] = Math.floor(random() * 256)
        }
        dirty = true
      }
      if (dirty) draw()
      bars.forEach((bar, i) => {
        const load = 0.3 + 0.7 * Math.abs(Math.sin(time * (0.8 + i * 0.37) + i))
        bar.scale.y = load * 1.6
        bar.position.y = 0.2 + bar.scale.y / 2
      })
      const depth = 2 + Math.floor((Math.sin(time * 0.9) * 0.5 + 0.5) * 3.99)
      frames.forEach((frame, i) => {
        frame.visible = i < depth
      })
      pops.update(time)
    },
    (hit, point, time) => {
      pops.pop(hit === dump ? panel.mesh : hit, time)
      if (hit !== dump) return
      const i = cellAt(point)
      if (i < 0) return
      bytes[i] = 0xff
      edited.add(i)
      draw()
    },
  )
}

/** The motherboard: traces carrying pulses, a CPU under a fan, RAM, capacitors and ports. */
function boardLayer(index: number): Layer {
  const built = shell(index, 'left', MATS.plate)
  const { content } = built
  const pops = new Pops()
  const random = seededRandom(index + 5)
  const pcbMaterial = toon('#1d2f63')
  built.disposables.push(() => pcbMaterial.dispose())
  block(content, pcbMaterial, [12.2, 0.1, 8.2], [0, 0, 0])

  const routes: Vector3[][] = []
  for (let i = 0; i < 9; i++) {
    const start = new Vector3(-5.6 + random() * 3, 0.11, -3.6 + random() * 7.2)
    const corner = new Vector3(start.x + 2 + random() * 3, 0.11, start.z)
    const end = new Vector3(corner.x, 0.11, -3.6 + random() * 7.2)
    routes.push([start, corner, end])
  }
  const segments: [[number, number, number], [number, number, number]][] = []
  for (const [a, b, c] of routes) {
    if (!a || !b || !c) continue
    segments.push([
      [Math.abs(b.x - a.x) + 0.08, 0.02, 0.08],
      [(a.x + b.x) / 2, 0.1, a.z],
    ])
    segments.push([
      [0.08, 0.02, Math.abs(c.z - b.z) + 0.08],
      [b.x, 0.1, (b.z + c.z) / 2],
    ])
  }
  boxes(content, MATS.periwinkle, segments)
  const pulses = routes.map((route, i) => ({
    mesh: block(content, MATS.glow, [0.18, 0.08, 0.18], [0, 0.1, 0]),
    route,
    t: i / routes.length,
    speed: 0.3 + random() * 0.2,
    boost: 0,
  }))

  const cpu = target(new Group(), 'cpu')
  cpu.position.set(-1.0, 0.1, -0.9)
  content.add(cpu)
  block(cpu, MATS.metal, [2.6, 0.16, 2.6], [0, 0, 0])
  boxes(
    cpu,
    MATS.metal,
    Array.from({ length: 9 }, (_, i) => [
      [2.2, 0.8, 0.07],
      [0, 0.16, -0.96 + i * 0.24],
    ]),
  )
  const fan = new Group()
  fan.position.y = 1.05
  cpu.add(fan)
  block(cpu, MATS.night, [2.3, 0.12, 2.3], [0, 0.96, 0], 'rounded')
  block(fan, MATS.muted, [0.55, 0.22, 0.55], [0, 0, 0], 'cylinder')
  for (let i = 0; i < 7; i++) {
    const blade = block(fan, MATS.soft, [0.9, 0.04, 0.3], [0, 0.08, 0])
    blade.position.set(
      Math.cos((i / 7) * Math.PI * 2) * 0.6,
      0.1,
      Math.sin((i / 7) * Math.PI * 2) * 0.6,
    )
    blade.rotation.set(0.35, -(i / 7) * Math.PI * 2, 0)
  }
  let fanSpeed = 4

  const ram = target(new Group(), 'ram')
  ram.position.set(2.3, 0.1, -1.2)
  content.add(ram)
  const sticks = [0, 0.7].map((x) => {
    const stick = new Group()
    stick.position.x = x
    ram.add(stick)
    block(stick, MATS.rim, [0.3, 0.2, 3.6], [0, 0, 0])
    block(stick, MATS.deep, [0.1, 1.2, 3.4], [0, 0.2, 0])
    block(stick, MATS.gold, [0.12, 0.1, 3.2], [0, 0.2, 0])
    boxes(
      stick,
      MATS.night,
      [0, 1, 2, 3].map((i) => [
        [0.14, 0.5, 0.55],
        [0, 0.55, -1.2 + i * 0.8],
      ]),
    )
    return stick
  })

  boxes(
    content,
    MATS.night,
    [
      [-4.2, -2.2],
      [-3.7, -2.2],
      [-3.2, -2.2],
      [1.0, 1.6],
      [1.5, 1.6],
      [-4.6, 0.4],
      [-4.6, 0.9],
      [3.8, 1.2],
    ].map(([x, z]) => [
      [0.36, 0.5, 0.36],
      [x ?? 0, 0.1, z ?? 0],
    ]),
    'cylinder',
  )
  boxes(
    content,
    MATS.metal,
    [
      [-4.2, -2.2],
      [-3.7, -2.2],
      [-3.2, -2.2],
      [1.0, 1.6],
      [1.5, 1.6],
      [-4.6, 0.4],
      [-4.6, 0.9],
      [3.8, 1.2],
    ].map(([x, z]) => [
      [0.3, 0.04, 0.3],
      [x ?? 0, 0.6, z ?? 0],
    ]),
    'cylinder',
  )
  const battery = target(
    block(content, MATS.metal, [1.0, 0.14, 1.0], [-4.4, 0.1, 2.4], 'cylinder'),
    'battery',
  )
  block(content, MATS.night, [0.8, 0.1, 0.8], [-2.2, 0.1, 2.3])
  const status = block(content, MATS.glow, [0.16, 0.08, 0.16], [-1.6, 0.1, 2.6])
  boxes(
    content,
    MATS.metal,
    [-5.0, -3.9, -2.8].map((x) => [
      [0.9, 0.7, 0.6],
      [x, 0.1, -3.7],
    ]),
  )
  boxes(
    content,
    MATS.night,
    [-5.0, -3.9, -2.8].map((x) => [
      [0.6, 0.3, 0.1],
      [x, 0.3, -3.42],
    ]),
  )

  return finish(
    'board',
    built,
    [cpu, ram, battery],
    ({ time, dt }) => {
      fanSpeed += (4 - fanSpeed) * Math.min(dt * 0.6, 1)
      fan.rotation.y += fanSpeed * dt
      for (const pulse of pulses) {
        pulse.boost = Math.max(pulse.boost - dt, 0)
        pulse.t = (pulse.t + dt * pulse.speed * (1 + pulse.boost * 3)) % 1
        const [a, b, c] = pulse.route
        if (!a || !b || !c) continue
        const first = a.distanceTo(b)
        const total = first + b.distanceTo(c)
        const along = pulse.t * total
        if (along < first) pulse.mesh.position.lerpVectors(a, b, along / first)
        else pulse.mesh.position.lerpVectors(b, c, (along - first) / (total - first))
        pulse.mesh.position.y = 0.12
      }
      status.visible = Math.floor(time * 1.5) % 2 === 0
      pops.update(time)
    },
    (hit, _point, time) => {
      if (hit === cpu) {
        fanSpeed = 26
        for (const pulse of pulses) pulse.boost = 1.5
      } else if (hit === ram) {
        sticks.forEach((stick, i) => {
          pops.pop(stick, time + i * 0.1)
        })
      } else {
        pops.pop(hit, time)
      }
    },
  )
}

/** Silicon: a die with four cores and a cache, beside one transistor switching electrons. */
function siliconLayer(index: number): Layer {
  const built = shell(index, 'right', MATS.plate)
  const { content } = built
  const pops = new Pops()

  const die = new Group()
  die.position.set(-1.9, 0, -0.4)
  content.add(die)
  block(die, MATS.night, [7.0, 0.3, 6.6], [0, 0, 0], 'rounded')
  boxes(
    die,
    MATS.gold,
    Array.from({ length: 28 }, (_, i) => {
      const side = Math.floor(i / 7)
      const k = -2.7 + (i % 7) * 0.9
      const x = side === 0 ? k : side === 1 ? 3.2 : side === 2 ? k : -3.2
      const z = side === 0 ? -3.0 : side === 1 ? k * 0.95 : side === 2 ? 3.0 : k * 0.95
      return [
        [0.3, 0.05, 0.3],
        [x, 0.3, z],
      ]
    }),
  )
  const cores = [
    [-1.4, -1.5],
    [1.4, -1.5],
    [-1.4, 0.9],
    [1.4, 0.9],
  ].map(([x, z], i) => {
    const core = target(new Group(), `core-${i}`)
    core.position.set(x ?? 0, 0.3, z ?? 0)
    die.add(core)
    block(core, MATS.deep, [2.5, 0.14, 2.1], [0, 0, 0], 'rounded')
    boxes(
      core,
      MATS.periwinkle,
      [0, 1, 2, 3, 4, 5].map((j) => [
        [0.62, 0.08, 0.55],
        [-0.75 + (j % 3) * 0.75, 0.14, -0.4 + Math.floor(j / 3) * 0.8],
      ]),
    )
    const light = block(core, MATS.glowCobalt, [2.3, 0.02, 1.9], [0, 0.23, 0])
    light.visible = false
    return { core, light, until: 0 }
  })
  block(die, MATS.lilac, [5.6, 0.12, 0.8], [0, 0.3, 2.55], 'rounded')
  boxes(
    die,
    MATS.soft,
    Array.from({ length: 12 }, (_, i) => [
      [0.36, 0.05, 0.5],
      [-2.5 + i * 0.45, 0.42, 2.55],
    ]),
  )

  const transistor = target(new Group(), 'gate')
  transistor.position.set(4.2, 0, -1.8)
  content.add(transistor)
  block(transistor, MATS.deep, [3.4, 0.6, 2.4], [0, 0, 0], 'rounded')
  block(transistor, MATS.periwinkle, [0.9, 0.3, 1.8], [-1.1, 0.6, 0], 'rounded')
  block(transistor, MATS.periwinkle, [0.9, 0.3, 1.8], [1.1, 0.6, 0], 'rounded')
  block(transistor, MATS.lilac, [1.0, 0.06, 2.0], [0, 0.6, 0])
  const gate = block(transistor, MATS.cobalt, [0.8, 0.5, 2.0], [0, 0.66, 0], 'rounded')
  for (const x of [-1.1, 1.1])
    block(transistor, MATS.metal, [0.16, 0.9, 0.16], [x, 0.9, 0], 'cylinder')
  const electrons = Array.from({ length: 10 }, (_, i) => ({
    mesh: block(transistor, MATS.glow, [0.16, 0.16, 0.16], [0, 0, 0], 'sphere'),
    phase: i / 10,
    lane: (i % 3) - 1,
  }))
  let on = true
  const bits = ['0', '1', '1', '0', '1'].map((text, i) => {
    const bit = label(content, text, 0.45, [2.8 + i * 0.6, 2, -3.6], {
      color: PALETTE.soft,
      weight: 700,
    })
    bit.mesh.rotation.x = Math.PI / 4
    built.disposables.push(bit.dispose)
    return bit.mesh
  })

  return finish(
    'silicon',
    built,
    [transistor, ...cores.map((c) => c.core)],
    ({ time, dt }) => {
      const beat = Math.floor(time * 1.2) % 4
      cores.forEach((c, i) => {
        c.light.visible = time < c.until || i === beat
      })
      gate.position.y = 0.66 + gate.scale.y / 2 + (on ? 0 : 0.12)
      for (const e of electrons) {
        if (on) e.phase = (e.phase + dt * 0.6) % 1
        e.mesh.visible = on
        e.mesh.position.set(-1.1 + e.phase * 2.2, 0.72, e.lane * 0.5)
      }
      bits.forEach((bit, i) => {
        const k = (time * 0.35 + i * 0.2) % 1
        bit.position.y = 1.2 + k * 2.2
        bit.scale.setScalar(Math.sin(k * Math.PI) + 0.001)
      })
      pops.update(time)
    },
    (hit, _point, time) => {
      if (hit === transistor) {
        on = !on
        pops.pop(gate, time)
        return
      }
      const core = cores.find((c) => c.core === hit)
      if (core) {
        core.until = time + 2
        pops.pop(core.core, time)
      }
    },
  )
}

export function createLayers(): Layer[] {
  return [browserLayer, codeLayer, networkLayer, memoryLayer, boardLayer, siliconLayer].map(
    (build, i) => {
      const layer = build(i)
      const disposables: (() => void)[] = []
      caption(layer.content, i, disposables)
      const link = spine(layer.root, i, disposables)
      const detail = DETAILS[i]?.(layer.content, disposables)
      const { update, dispose } = layer
      return {
        ...layer,
        update(tick) {
          update(tick)
          link(tick.time)
          detail?.(tick)
        },
        dispose() {
          dispose()
          for (const fn of disposables) fn()
        },
      }
    },
  )
}
