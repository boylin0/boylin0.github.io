import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CurvePath,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  LineCurve3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshToonMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { PALETTE, textTexture, toon } from '@/lib/scene/materials'
import { Particles } from '@/lib/scene/Particles'
import { FACING_CAMERA, Robot } from '@/lib/scene/Robot'
import { type Hit, type Shot, type Spring, Stage, step } from '@/lib/scene/Stage'
import type { WebGLCanvas } from '@/lib/scene/webgl'
import { Cue, Screen } from './story'

/** Board size in units; its top face is at y = 0. */
const BOARD = { width: 9, depth: 6.4 }
/** How fast the signal runs along the trace, in units per second. */
const SIGNAL_SPEED = 7
/** Seconds without a click before the key presses itself. */
const AUTO_PRESS = 3.6
const TRACE_Y = 0.035
const SERVER = new Vector3(6.4, -0.6, -1.4)

/** Corners of the copper trace, from the key switch to the network jack. */
const TRACE = [
  [-2.85, -1.7],
  [-1.7, -1.7],
  [-1.7, -0.45],
  [-1.15, -0.45],
  [-0.05, -0.45],
  [0.6, -0.45],
  [0.6, 0.25],
  [0.95, 0.25],
  [2.3, 0.25],
  [3.0, 0.25],
  [3.0, 1.6],
  [3.5, 1.6],
].map(([x, z]) => new Vector3(x, TRACE_Y, z))

const STATIONS = ['pin', 'firmware', 'kernel', 'network', 'server'] as const

/** The beats of the story told beside the board, in the order the text tells them. */
const BEAT = { keypress: 0, pin: 1, chips: 2, network: 3, opened: 4, ai: 5, still: 6 } as const
const KEY = new Vector3(-3.2, 0, -1.7)
/** Where the old disk lies, and the AI chip lands once it is gone. */
const RELIC = new Vector3(1.6, 0, 2.2)
/** Where the robot stands in each beat. */
const SPOTS = [
  KEY,
  new Vector3(-1.75, 0, -1.0),
  new Vector3(0.5, 0, -1.25),
  new Vector3(3.15, 0, 2.6),
  new Vector3(0.35, 0, 1.55),
  new Vector3(0.6, 0, 2.75),
  new Vector3(2.55, 0, 2.8),
]
const ROBOT_SCALE = 0.24
/** Where the readout hangs, over the back of the board and clear of the labels. */
const READOUT = new Vector3(0.1, 2.5, -2.9)
/**
 * The camera's shot for each beat: it follows the signal from the key to the server, pulls
 * back while the board is opened up, then closes in on the AI chip.
 */
const SHOTS: (Shot | null)[] = [
  { focus: new Vector3(-1.5, 1.0, -2.1), span: 4.2 },
  { focus: new Vector3(-0.9, 1.1, -2.3), span: 4.2 },
  { focus: new Vector3(-0.4, 0.9, -1.5), span: 4.4 },
  { focus: new Vector3(4.0, 1.4, -1.0), span: 5.6 },
  null,
  { focus: new Vector3(1.5, 1.0, 2.2), span: 3.6 },
  { focus: new Vector3(1.9, 0.8, 2.4), span: 3.2 },
]
/** Where the focus ring sits in each beat, with its radius; a second stop follows `next`. */
const FOCUS: { at: Vector3; radius: number; next?: { at: Vector3; radius: number } }[] = [
  { at: KEY, radius: 0.75 },
  { at: new Vector3(-2.3, 0, -1.7), radius: 0.45 },
  {
    at: new Vector3(-0.6, 0, -0.45),
    radius: 0.85,
    next: { at: new Vector3(1.6, 0, 0.25), radius: 1.0 },
  },
  {
    at: new Vector3(3.9, 0, 1.6),
    radius: 0.7,
    next: { at: new Vector3(SERVER.x, SERVER.y + 0.08, SERVER.z), radius: 1.0 },
  },
  { at: new Vector3(0.4, 0, 0), radius: 0 },
  { at: RELIC, radius: 0.85 },
  { at: RELIC, radius: 0.85 },
]
/** Seconds the focus ring waits before moving on to its second stop. */
const FOCUS_NEXT_AT = 1.4
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'
const CODE = ['def press(key):', '  scan = read(pin)', '  send(irq, scan)', '  return ok']
type Station = (typeof STATIONS)[number]

const TRACE_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSway;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 p = position;
  p.y += sin(uv.x * 3.14159) * sin(uTime * 1.6) * uSway;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

/**
 * Copper that lights up where the signal is: a bright head, a fading tail behind it, and a dim
 * glow left along the path it took. `uHead` and `uStart` are distances along the whole path.
 */
const TRACE_FRAGMENT = /* glsl */ `
uniform float uHead;
uniform float uFrom;
uniform float uStart;
uniform float uLength;
uniform float uFade;
uniform vec3 uBase;
uniform vec3 uGlow;
uniform vec3 uHot;
varying vec2 vUv;

void main() {
  float s = uStart + vUv.x * uLength;
  float behind = uHead - s;
  float lit = step(0.0, behind) * step(uFrom, s);
  float head = lit * exp(-behind * 2.2);
  float trail = lit * uFade * 0.45;
  vec3 color = mix(uBase, uGlow, clamp(trail + head, 0.0, 1.0));
  color = mix(color, uHot, smoothstep(0.55, 1.0, head));
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`

type Pulse = { from: number; head: number; fade: number; startedAt: number; reported: Set<Station> }

/**
 * A circuit board cut open like a cross-section, tracing a key press from the switch pin
 * through the firmware and the kernel to the network jack, along a cable to a server and back.
 * Every part answers a click: stations send a signal from where they are, the board comes
 * apart and back together, and the props move.
 */
export class CircuitScene extends Stage {
  static create(container: HTMLElement, gl: WebGLCanvas, readTilt: () => [number, number]) {
    return Stage.boot(new CircuitScene(container, gl, readTilt))
  }

  private readonly trace = new CurvePath<Vector3>()
  private readonly cable: CatmullRomCurve3
  private readonly traceLength: number
  private readonly total: number
  private readonly stationAt = new Map<Station, number>()
  private readonly uniforms = {
    head: { value: -10 },
    from: { value: 0 },
    fade: { value: 0 },
    sway: { value: 0.04 },
  }
  private readonly returnHead = { value: -10 }
  private pulse: Pulse | null = null
  private replyAt = Number.NEGATIVE_INFINITY

  private readonly keyCap = new Group()
  private readonly stem = new Group()
  private readonly spring: Mesh
  private readonly keySpring: Spring = { x: 0, v: 0 }
  private keyHeld = false
  private lastPressAt = 0

  private readonly bead: Mesh
  private readonly packets: Mesh[] = []
  private readonly reply: Mesh
  private readonly labels = new Map<Station, { sprite: Sprite; size: Vector3; pop: Spring }>()
  private readonly parts: {
    group: Group
    lift: number
    spring: Spring
    phase: number
    y: number
  }[] = []
  private readonly vias: { mesh: Mesh; at: number }[] = []
  private readonly fans: { blades: Group; speed: number; boostUntil: number }[] = []
  private readonly leds: { material: MeshToonMaterial; station: Station | 'power' }[] = []
  private readonly serverLeds: MeshToonMaterial[] = []
  private readonly bounces = new Map<string, { group: Group; spring: Spring }>()
  private readonly flashes = new Map<Station | 'via', number>()
  private drawer!: { mesh: Group; spring: Spring; openUntil: number }
  private screw!: { group: Group; spin: Spring; hop: Spring }
  private driver!: { group: Group; roll: Spring }
  private explodeUntil = Number.NEGATIVE_INFINITY
  private explodedAt = Number.NEGATIVE_INFINITY
  private readonly motes: InstancedMesh
  private readonly moteSeeds: Vector3[] = []
  private readonly sparks: Particles
  private readonly rings: Particles
  private readonly matrix = new Matrix4()
  private readonly robot: Robot
  private readonly robotY: Spring = { x: 0, v: 0 }
  private readonly lifted = new Map<Group, number>()
  private readonly chipGroups: { firmware?: Group; kernel?: Group } = {}
  private beat = -1
  private beatAt = 0
  private story!: {
    readout: Cue
    screen: Screen
    ring: Mesh
    ringAt: Vector3
    ringSize: Spring
    probe: Cue
    relic: Cue
    ai: Cue
    aiDrop: Spring
    lid: Group
    lidOpen: Spring
    code: Cue
    codeScreen: Screen
    tool: Cue
    firmware: Group
    kernel: Group
    sentAt: number
    hopAt: number
    crumbled: boolean
    opened: boolean
  }

  private constructor(container: HTMLElement, gl: WebGLCanvas, readTilt: () => [number, number]) {
    super(container, gl, readTilt, { shadow: 9 })

    for (let i = 0; i < TRACE.length - 1; i++) {
      this.trace.add(new LineCurve3(TRACE[i] as Vector3, TRACE[i + 1] as Vector3))
    }
    this.cable = new CatmullRomCurve3([
      new Vector3(4.45, 0.28, 1.6),
      new Vector3(5.2, -0.5, 1.4),
      new Vector3(5.9, -0.9, 0.4),
      new Vector3(6.2, -0.2, -0.5),
      new Vector3(SERVER.x - 0.15, SERVER.y + 1.2, SERVER.z + 0.62),
    ])
    this.traceLength = this.trace.getLength()
    this.total = this.traceLength + 0.9 + this.cable.getLength()
    this.stationAt.set('pin', 0)
    this.stationAt.set('firmware', this.distanceTo(new Vector3(-0.6, 0, -0.45)))
    this.stationAt.set('kernel', this.distanceTo(new Vector3(1.6, 0, 0.25)))
    this.stationAt.set('network', this.traceLength + 0.4)
    this.stationAt.set('server', this.total)

    this.buildBoard()
    this.buildSilkscreen()
    this.buildTraces()
    this.spring = this.buildKey()
    this.buildChips()
    this.buildPassives()
    this.buildJackAndServer()
    this.buildProps()
    this.buildLabels()

    this.bead = new Mesh(
      new SphereGeometry(0.17, 12, 8),
      new MeshBasicMaterial({ color: PALETTE.paper }),
    )
    this.world.add(this.bead)
    const packet = new BoxGeometry(0.16, 0.16, 0.16)
    const packetMaterial = toon(PALETTE.soft, { emissive: PALETTE.cobalt, emissiveIntensity: 0.6 })
    for (let i = 0; i < 3; i++) {
      const mesh = new Mesh(packet, packetMaterial)
      mesh.visible = false
      this.world.add(mesh)
      this.packets.push(mesh)
    }
    this.reply = new Mesh(
      packet,
      toon(PALETTE.cobalt, { emissive: PALETTE.cobalt, emissiveIntensity: 0.8 }),
    )
    this.reply.visible = false
    this.world.add(this.reply)

    this.sparks = new Particles(
      this.world,
      new BoxGeometry(0.05, 0.05, 0.16),
      new MeshBasicMaterial({ color: PALETTE.paper }),
      24,
    )
    this.rings = new Particles(
      this.world,
      new TorusGeometry(0.35, 0.025, 6, 32).rotateX(Math.PI / 2),
      new MeshBasicMaterial({ color: PALETTE.soft, depthWrite: false }),
      8,
      true,
    )

    this.motes = new InstancedMesh(
      new SphereGeometry(0.03, 5, 4),
      new MeshBasicMaterial({ color: PALETTE.soft, transparent: true, opacity: 0.7 }),
      18,
    )
    for (let i = 0; i < this.motes.count; i++) {
      this.moteSeeds.push(
        new Vector3(
          (this.random() - 0.5) * BOARD.width,
          0.3 + this.random() * 2,
          (this.random() - 0.5) * BOARD.depth,
        ),
      )
    }
    this.world.add(this.motes)

    this.robot = new Robot({
      onTakeoff: () => {},
      onLand: () => {
        // Landing on the key presses it.
        if (this.onKey(this.robot.position)) {
          this.keySpring.v += 10
          this.send(0)
          this.spark(KEY.clone().setY(1.2), 3)
        }
      },
      onStep: () => {},
    })
    this.robot.scale.setScalar(ROBOT_SCALE)
    this.robot.position.copy(SPOTS[0] as Vector3)
    this.world.add(this.robot)
    this.register(this.robot, 'robot')
    this.buildStory()
    this.tick(0, 0)
  }

  /** Room for the parts lifting off the board when it comes apart. */
  protected reach() {
    const { readout, probe, relic, ai, code } = this.story
    const points = [new Vector3(-3.2, 2.2, -1.7), new Vector3(1.6, 2.1, 0.25)]
    for (const cue of [readout, probe, relic, ai, code]) points.push(...cue.corners)
    // The robot hopping on the key, and the AI chip dropping in from above.
    points.push(KEY.clone().setY(2.6), RELIC.clone().setY(2.4))
    return points
  }

  pressDefault() {
    if (this.isRunning) this.pressKey()
  }

  protected onHoldStart(hit: Hit | null) {
    if (!hit || hit.name === 'key') this.keyHeld = true
  }

  protected onHoldEnd() {
    this.keyHeld = false
  }

  protected onPress(hit: Hit | null) {
    if (!this.isRunning) return
    const t = this.clock.value
    this.lastPressAt = t
    const name = hit?.name ?? 'board'
    const station = STATIONS.find((s) => name === s || name === `label-${s}`)

    if (name === 'robot') {
      this.robot.hop()
      this.robot.cheer()
    } else if (name === 'key' || !hit) {
      this.pressKey()
    } else if (station === 'server') {
      this.drawer.openUntil = t + 1.6
      this.drawer.spring.v += 6
      const fan = this.fans[1]
      if (fan) fan.boostUntil = t + 2
      this.flashes.set('server', t)
      this.popLabel('server')
      this.emitRing(SERVER.clone().setY(SERVER.y + 0.1), 1.6)
    } else if (station) {
      this.send(this.stationAt.get(station) ?? 0)
      this.popLabel(station)
      this.bounce(station)
      if (station === 'kernel') {
        const fan = this.fans[0]
        if (fan) fan.boostUntil = t + 2
      }
    } else if (name.startsWith('part-')) {
      this.bounce(name)
      const group = this.bounces.get(name)?.group
      if (group) this.spark(group.position.clone().setY(0.4), 5)
    } else if (name === 'fan') {
      const fan = this.fans[0]
      if (fan) fan.boostUntil = t + 2.5
    } else if (name === 'screw') {
      this.screw.spin.v += 30
      this.screw.hop.v += 5
    } else if (name === 'driver') {
      this.driver.roll.v += 6
    } else if (name === 'cable') {
      this.uniforms.sway.value = 0.35
    } else {
      // The board itself: everything lifts off its pads, then settles back.
      this.explode(t, t + 1.8)
      this.spark(hit.point.clone().setY(0.1), 4)
    }
  }

  protected onCue(index: number) {
    const t = this.clock.value
    this.beat = index
    this.beatAt = t
    this.lastPressAt = t
    const story = this.story
    story.sentAt = t
    story.hopAt = t + 0.6
    story.readout.spring.v += 4
    // Only the beat about opening things up keeps the board apart.
    if (index !== BEAT.opened) this.explodeUntil = Math.min(this.explodeUntil, t)
    const spot = SPOTS[index] ?? KEY
    this.robot.walkTo(spot.x, spot.z)
    this.robot.facing = null
    this.robot.sad = false
    this.setShot(SHOTS[index] ?? null)

    switch (index) {
      case BEAT.pin:
        this.robot.facing = Math.atan2(-2.3 - spot.x, -1.7 - spot.z)
        this.popLabel('pin')
        break
      case BEAT.chips:
        this.robot.facing = Math.atan2(0.5 - spot.x, -0.1 - spot.z)
        this.popLabel('firmware')
        this.popLabel('kernel')
        break
      case BEAT.network:
        this.robot.facing = Math.atan2(5 - spot.x, 0.6 - spot.z)
        this.popLabel('network')
        this.popLabel('server')
        break
      case BEAT.opened:
        this.explode(t, Number.POSITIVE_INFINITY)
        this.robot.cheer()
        break
      case BEAT.ai:
        this.robot.facing = Math.atan2(RELIC.x - spot.x, RELIC.z - spot.z)
        break
      case BEAT.still:
        this.robot.facing = Math.atan2(RELIC.x - spot.x, RELIC.z - spot.z)
        break
    }
  }

  /** Lifts every part off its pad until `until`. */
  private explode(t: number, until: number) {
    if (t >= this.explodeUntil) {
      this.explodedAt = t
      for (const part of this.parts) part.spring.v += 4 + part.lift * 3
    }
    this.explodeUntil = until
  }

  protected rest() {
    this.clock.value = 0
    this.beat = -1
    this.robot.position.copy(SPOTS[0] as Vector3)
    this.robot.rest()
    this.robot.facing = null
    this.robotY.x = this.robotY.v = 0
    this.lifted.clear()
    const story = this.story
    for (const cue of [story.readout, story.probe, story.ai, story.code, story.tool]) cue.set(false)
    story.relic.set(true)
    story.crumbled = false
    story.opened = false
    story.lidOpen.x = story.lidOpen.v = 0
    this.pulse = null
    this.uniforms.head.value = -10
    this.uniforms.fade.value = 0
    this.returnHead.value = -10
    this.replyAt = Number.NEGATIVE_INFINITY
    this.explodeUntil = Number.NEGATIVE_INFINITY
    this.explodedAt = Number.NEGATIVE_INFINITY
    this.lastPressAt = 0
    this.keyHeld = false
    this.keySpring.x = this.keySpring.v = 0
    this.flashes.clear()
    this.sparks.clear()
    this.rings.clear()
  }

  protected tick(dt: number, t: number) {
    // The key presses itself while nobody is clicking, as in a demo loop.
    if (dt > 0 && this.beat < 0 && t - this.lastPressAt > AUTO_PRESS && !this.pulse) {
      this.lastPressAt = t
      this.pressKey()
    }

    // Key travel: held down, or springing back with an overshoot.
    const pressing =
      this.keyHeld ||
      (this.pulse !== null && t - this.pulse.startedAt < 0.12 && this.pulse.from === 0)
    step(this.keySpring, pressing ? 1 : 0, 26, 0.35, dt)
    const travel = Math.max(-0.3, this.keySpring.x)
    this.keyCap.position.y = 0.95 - travel * 0.28
    this.stem.position.y = 0.62 - travel * 0.28
    this.spring.scale.y = 1 - travel * 0.45

    this.updateStory(dt, t)
    this.updatePulse(dt, t)
    this.updateParts(dt, t)
    this.updateLights(t)

    for (const [i, seed] of this.moteSeeds.entries()) {
      this.matrix.makeTranslation(
        seed.x + Math.sin(t * 0.3 + i) * 0.4,
        seed.y + Math.sin(t * 0.5 + i * 2.1) * 0.3,
        seed.z + Math.cos(t * 0.25 + i) * 0.4,
      )
      this.motes.setMatrixAt(i, this.matrix)
    }
    this.motes.instanceMatrix.needsUpdate = true

    this.uniforms.sway.value = Math.max(0.04, this.uniforms.sway.value - dt * 0.25)
    this.sparks.update(dt)
    this.rings.update(dt)
  }

  // ---- Story ----

  /** Whether a point is over the key cap. */
  private onKey(point: Vector3) {
    return Math.abs(point.x - KEY.x) < 0.5 && Math.abs(point.z - KEY.z) < 0.5
  }

  private buildStory() {
    // The readout: what the signal is at the stop being read.
    const readoutGroup = new Group()
    readoutGroup.position.copy(READOUT)
    readoutGroup.rotation.y = FACING_CAMERA
    const panel = new Mesh(new RoundedBoxGeometry(3.7, 1.45, 0.12, 2, 0.08), toon(PALETTE.navy))
    panel.castShadow = true
    readoutGroup.add(panel)
    const screen = new Screen(3.54, 1.29, 640)
    screen.mesh.position.z = 0.065
    readoutGroup.add(screen.mesh)
    this.world.add(readoutGroup)

    // A glowing ring on the board around the stop being read.
    const ring = new Mesh(
      new TorusGeometry(1, 0.035, 6, 48).rotateX(Math.PI / 2),
      new MeshBasicMaterial({ color: PALETTE.soft, transparent: true, opacity: 0.8 }),
    )
    ring.visible = false
    this.world.add(ring)

    // An oscilloscope probe on the switch pin, wired to the readout.
    const tip = new Vector3(-2.3, 0.07, -1.7)
    const probeGroup = new Group()
    probeGroup.position.copy(tip)
    const axis = new Vector3(0.75, 1, 0.85).normalize()
    const body = new Group()
    body.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis)
    const point = new Mesh(
      new ConeGeometry(0.07, 0.3, 8).translate(0, 0.15, 0).rotateX(Math.PI),
      toon(PALETTE.lilac),
    )
    point.position.y = 0.3
    const barrel = new Mesh(new CylinderGeometry(0.17, 0.17, 1.25, 12), toon(PALETTE.cobalt))
    barrel.position.y = 0.95
    barrel.castShadow = true
    const collar = new Mesh(new CylinderGeometry(0.2, 0.2, 0.12, 12), toon(PALETTE.paper))
    collar.position.y = 0.36
    body.add(point, barrel, collar)
    probeGroup.add(body)
    const top = axis.clone().multiplyScalar(1.58)
    const lead = new CatmullRomCurve3([
      top,
      top.clone().add(new Vector3(0.3, 0.5, 0.1)),
      READOUT.clone()
        .sub(tip)
        .add(new Vector3(-0.6, -0.9, 0.2)),
      READOUT.clone()
        .sub(tip)
        .add(new Vector3(-0.4, -0.6, 0.05)),
    ])
    probeGroup.add(new Mesh(new TubeGeometry(lead, 40, 0.03, 5, false), toon(PALETTE.soft)))
    this.world.add(probeGroup)

    // An old game disk, until it crumbles away.
    const relicGroup = new Group()
    relicGroup.position.copy(RELIC)
    relicGroup.rotation.y = 0.35
    const disk = new Mesh(new RoundedBoxGeometry(1.0, 0.08, 1.0, 2, 0.03), toon(PALETTE.navy))
    disk.position.y = 0.05
    disk.castShadow = true
    const shutter = new Mesh(new BoxGeometry(0.5, 0.09, 0.32), toon(PALETTE.lilac))
    shutter.position.set(0.05, 0.05, -0.3)
    const { texture: swf } = textTexture('SWF', {
      size: 64,
      color: PALETTE.navy,
      background: PALETTE.paper,
      padding: 18,
    })
    const sticker = new Mesh(
      new PlaneGeometry(0.62, 0.36).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: swf }),
    )
    sticker.position.set(0, 0.095, 0.18)
    relicGroup.add(disk, shutter, sticker)
    this.world.add(relicGroup)

    // The AI chip that lands where the disk was, with a lid that comes off.
    const aiGroup = new Group()
    aiGroup.position.copy(RELIC)
    const aiBody = new Mesh(new RoundedBoxGeometry(0.9, 0.16, 0.9, 2, 0.03), toon(PALETTE.dusk))
    aiBody.position.y = 0.1
    aiBody.castShadow = true
    aiGroup.add(aiBody)
    const legGeometry = new BoxGeometry(0.06, 0.05, 0.16)
    const legMaterial = toon(PALETTE.lilac)
    for (let side = 0; side < 4; side++) {
      for (let i = 0; i < 6; i++) {
        const along = -0.375 + i * 0.15
        const leg = new Mesh(legGeometry, legMaterial)
        if (side < 2) leg.position.set(along, 0.04, side ? 0.5 : -0.5)
        else {
          leg.position.set(side === 2 ? 0.5 : -0.5, 0.04, along)
          leg.rotation.y = Math.PI / 2
        }
        aiGroup.add(leg)
      }
    }
    const die = new Mesh(
      new BoxGeometry(0.42, 0.04, 0.42),
      toon(PALETTE.cobalt, { emissive: PALETTE.cobalt, emissiveIntensity: 0.9 }),
    )
    die.position.y = 0.19
    aiGroup.add(die)
    const lid = new Group()
    lid.position.set(-0.45, 0.2, 0)
    const lidPlate = new Mesh(new RoundedBoxGeometry(0.9, 0.06, 0.9, 2, 0.02), toon(PALETTE.dusk))
    lidPlate.position.x = 0.45
    lidPlate.castShadow = true
    const { texture: aiMark } = textTexture('AI', { size: 72, color: PALETTE.soft })
    const mark = new Mesh(
      new PlaneGeometry(0.42, 0.26).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: aiMark, transparent: true }),
    )
    mark.position.set(0.45, 0.035, 0)
    lid.add(lidPlate, mark)
    aiGroup.add(lid)
    this.world.add(aiGroup)

    // Code the AI chip writes, floating over it.
    const codeGroup = new Group()
    codeGroup.position.copy(RELIC).add(new Vector3(0, 1.35, 0))
    codeGroup.rotation.y = FACING_CAMERA
    const codeScreen = new Screen(1.7, 0.9, 384)
    codeGroup.add(codeScreen.mesh)
    this.world.add(codeGroup)

    // A screwdriver the robot carries in the last beat, sized to its hand.
    const tool = new Group()
    const toolHandle = new Mesh(new CylinderGeometry(0.16, 0.16, 0.7, 8), toon(PALETTE.cobalt))
    const toolShaft = new Mesh(new CylinderGeometry(0.05, 0.05, 0.9, 6), toon(PALETTE.lilac))
    toolShaft.position.y = -0.75
    tool.add(toolHandle, toolShaft)
    tool.rotation.x = 1.2
    this.robot.hold(tool)

    // Dies under the two chips, seen when the chips lift.
    for (const [x, z, size] of [
      [-0.6, -0.45, 1.0],
      [1.6, 0.25, 1.25],
    ] as const) {
      const base = new Mesh(new BoxGeometry(size * 0.75, 0.02, size * 0.75), toon(PALETTE.lilac))
      base.position.set(x, 0.02, z)
      const core = new Mesh(
        new BoxGeometry(size * 0.4, 0.03, size * 0.4),
        toon(PALETTE.cobalt, { emissive: PALETTE.cobalt, emissiveIntensity: 0.8 }),
      )
      core.position.set(x, 0.04, z)
      this.world.add(base, core)
    }

    this.story = {
      readout: new Cue(readoutGroup),
      screen,
      ring,
      ringAt: KEY.clone(),
      ringSize: { x: 0, v: 0 },
      probe: new Cue(probeGroup),
      relic: new Cue(relicGroup),
      ai: new Cue(aiGroup),
      aiDrop: { x: 0, v: 0 },
      lid,
      lidOpen: { x: 0, v: 0 },
      code: new Cue(codeGroup),
      codeScreen,
      tool: new Cue(tool),
      firmware: this.chipGroups.firmware ?? new Group(),
      kernel: this.chipGroups.kernel ?? new Group(),
      sentAt: 0,
      hopAt: 0,
      crumbled: false,
      opened: false,
    }
    this.story.relic.set(true)
  }

  private updateStory(dt: number, t: number) {
    const story = this.story
    const beat = this.beat
    const age = t - this.beatAt
    const robot = this.robot

    // The robot stands on the board, or on the key cap, riding it down when it is pressed.
    const surface = this.onKey(robot.position) ? this.keyCap.position.y + 0.21 : 0
    if (surface > this.robotY.x + 0.3 && !robot.airborne) robot.hop()
    step(this.robotY, surface, 16, 0.7, dt)
    robot.position.y = this.robotY.x
    robot.hovered = (this.hovered?.userData.hit as string | undefined) === 'robot'
    robot.update(dt)

    // Each beat keeps the signal going from its own stop.
    if (dt > 0 && beat >= 0) {
      if (beat === BEAT.keypress && t > story.hopAt && this.onKey(robot.position)) {
        story.hopAt = t + 1.5
        robot.hop()
      }
      const from: Station | null =
        beat === BEAT.pin
          ? 'pin'
          : beat === BEAT.chips
            ? 'firmware'
            : beat === BEAT.network
              ? 'network'
              : null
      if (from && t - story.sentAt > 1.6 && !this.pulse) {
        story.sentAt = t
        this.send(this.stationAt.get(from) ?? 0)
        this.popLabel(from)
      }
    }

    // The chips lift to show their dies while the story is at them.
    this.lifted.set(story.firmware, beat === BEAT.chips ? 0.9 : 0)
    this.lifted.set(story.kernel, beat === BEAT.chips && age > FOCUS_NEXT_AT ? 1.1 : 0)

    // The old disk crumbles into dust, then the AI chip drops into its place.
    const gone = beat >= BEAT.ai
    if (gone && !story.crumbled) {
      story.crumbled = true
      for (let i = 0; i < 18; i++) {
        const angle = this.random() * Math.PI * 2
        this.sparks.emit({
          position: RELIC.clone().add(
            new Vector3((this.random() - 0.5) * 0.8, 0.1, (this.random() - 0.5) * 0.8),
          ),
          velocity: new Vector3(
            Math.cos(angle) * 0.8,
            1.5 + this.random() * 1.5,
            Math.sin(angle) * 0.8,
          ),
          life: 0.9 + this.random() * 0.4,
          gravity: 4,
          spin: 6,
          scale: 1.6,
        })
      }
    }
    if (!gone) story.crumbled = false
    story.relic.shown = !gone
    const landed = beat === BEAT.ai ? age > 0.9 : beat > BEAT.ai
    if (landed && !story.ai.shown) {
      story.aiDrop.x = 2.2
      story.aiDrop.v = 0
    }
    story.ai.shown = landed
    step(story.aiDrop, 0, 6, 0.3, dt)
    story.ai.object.position.y = Math.max(story.aiDrop.x, 0)
    if (landed && story.aiDrop.x < 0.05 && story.aiDrop.v < -2)
      this.emitRing(RELIC.clone().setY(0.05), 1.4)
    story.code.shown = beat === BEAT.ai && age > 1.4

    // Last beat: the robot takes the screwdriver to the AI chip and opens it.
    story.tool.shown = beat === BEAT.still
    // The board's own screwdriver is the one in the robot's hand.
    if (this.driver.group.parent) this.driver.group.parent.visible = beat !== BEAT.still
    const opening = beat === BEAT.still && age > 1.6
    if (opening && !story.opened) {
      story.opened = true
      story.lidOpen.v += 6
      this.spark(RELIC.clone().setY(0.4), 8)
      this.screw.spin.v += 30
      this.screw.hop.v += 5
      robot.cheer()
    }
    if (!opening) story.opened = false
    step(story.lidOpen, opening ? 1 : 0, 6, 0.5, dt)
    story.lid.rotation.z = story.lidOpen.x * 1.9
    story.lid.position.y = 0.2 + Math.max(story.lidOpen.x, 0) * 0.15

    // The probe stays on the pin for its beat.
    story.probe.shown = beat === BEAT.pin
    story.readout.shown = beat >= 0
    for (const cue of [story.readout, story.probe, story.relic, story.ai, story.code, story.tool])
      cue.update(dt)
    story.readout.object.position.y = READOUT.y + Math.sin(t * 1.2) * 0.05

    // The focus ring moves to the stop being read, then to its second stop.
    const focus = FOCUS[beat]
    const stop = focus?.next && age > FOCUS_NEXT_AT ? focus.next : focus
    const radius = stop && beat !== BEAT.opened ? stop.radius : 0
    if (stop) story.ringAt.lerp(stop.at, Math.min(dt * 6, 1))
    step(story.ringSize, radius, 8, 0.5, dt)
    const size = Math.max(story.ringSize.x, 0) * (1 + Math.sin(t * 4) * 0.04)
    story.ring.visible = size > 0.02
    story.ring.position.copy(story.ringAt).setY(story.ringAt.y + 0.05)
    story.ring.scale.setScalar(Math.max(size, 0.001))
    ;(story.ring.material as MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 4) * 0.25

    if (beat >= 0) story.screen.update(t, (ctx) => this.drawReadout(ctx, beat, age, t))
    if (story.code.object.visible) story.codeScreen.update(t, (ctx) => this.drawCode(ctx, age))
  }

  /** The readout: what the signal is at the stop the story is at. */
  private drawReadout(ctx: CanvasRenderingContext2D, beat: number, age: number, t: number) {
    const { width: w, height: h } = ctx.canvas
    ctx.fillStyle = PALETTE.navy
    ctx.fillRect(0, 0, w, h)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    const titles = [
      'KEYPRESS',
      'PIN',
      'FIRMWARE → KERNEL',
      'NETWORK → SERVER',
      'OPENED',
      'NOW',
      'STILL',
    ]
    ctx.fillStyle = PALETTE.muted
    ctx.font = `600 ${h * 0.13}px ${MONO}`
    ctx.fillText(titles[beat] ?? '', w * 0.05, h * 0.17)
    const big = `700 ${h * 0.27}px ${MONO}`
    const small = `600 ${h * 0.16}px ${MONO}`
    const blink = Math.floor(t * 2) % 2 === 0
    ctx.fillStyle = PALETTE.paper

    if (beat === BEAT.keypress) {
      ctx.font = big
      ctx.fillText(this.keySpring.x > 0.3 ? 'KEY_A  ↓ down' : 'KEY_A  ↑ up', w * 0.05, h * 0.55)
      ctx.font = small
      ctx.fillStyle = PALETTE.soft
      ctx.fillText('switch contact closes', w * 0.05, h * 0.82)
    } else if (beat === BEAT.pin) {
      // A square wave scrolling past, as on a scope.
      ctx.strokeStyle = PALETTE.soft
      ctx.lineWidth = 4
      ctx.beginPath()
      for (let x = 0; x <= w * 0.56; x += 2) {
        const phase = (x / (w * 0.2) + t * 1.5) % 1
        const y = phase < 0.5 ? h * 0.42 : h * 0.78
        if (x === 0) ctx.moveTo(w * 0.05 + x, y)
        else ctx.lineTo(w * 0.05 + x, y)
      }
      ctx.stroke()
      ctx.font = big
      ctx.fillStyle = PALETTE.paper
      ctx.fillText('3.3 V', w * 0.66, h * 0.6)
    } else if (beat === BEAT.chips) {
      ctx.font = small
      ctx.fillStyle = age > FOCUS_NEXT_AT ? PALETTE.muted : PALETTE.paper
      ctx.fillText('scan code  0x04', w * 0.05, h * 0.46)
      ctx.fillStyle = age > FOCUS_NEXT_AT ? PALETTE.paper : PALETTE.muted
      ctx.fillText('irq 1  →  input event', w * 0.05, h * 0.74)
    } else if (beat === BEAT.network) {
      ctx.font = small
      ctx.fillStyle = PALETTE.paper
      ctx.fillText('TCP :443', w * 0.05, h * 0.46)
      ctx.fillStyle = age > FOCUS_NEXT_AT ? PALETTE.paper : PALETTE.muted
      ctx.fillText('←  200 OK', w * 0.05, h * 0.74)
      ctx.fillStyle = PALETTE.soft
      for (let i = 0; i < 4; i++) {
        const x = w * (0.5 + ((t * 0.6 + i * 0.25) % 1) * 0.42)
        ctx.fillRect(x, h * 0.42, h * 0.08, h * 0.08)
      }
    } else if (beat === BEAT.opened) {
      ctx.font = small
      const stops = ['pin', 'firmware', 'kernel', 'network', 'server']
      for (const [i, stop] of stops.entries()) {
        const shown = age > 0.25 * (i + 1)
        ctx.fillStyle = shown ? PALETTE.paper : PALETTE.dusk
        const x = w * (0.05 + (i % 3) * 0.32)
        const y = h * (i < 3 ? 0.46 : 0.76)
        ctx.fillText(`✓ ${stop}`, x, y)
      }
    } else if (beat === BEAT.ai) {
      ctx.font = big
      ctx.fillStyle = PALETTE.paper
      ctx.fillText(age < 0.9 ? 'SWF  ✕' : 'AI  writes code', w * 0.05, h * 0.55)
      ctx.font = small
      ctx.fillStyle = PALETTE.soft
      ctx.fillText(age < 0.9 ? 'Flash is gone' : 'new parts to open', w * 0.05, h * 0.82)
    } else if (beat === BEAT.still) {
      ctx.font = big
      ctx.fillStyle = PALETTE.paper
      const typed = '$ open ./ai'.slice(0, Math.floor(age * 8))
      ctx.fillText(`${typed}${blink ? '_' : ''}`, w * 0.05, h * 0.55)
      ctx.font = small
      ctx.fillStyle = PALETTE.soft
      ctx.fillText('still taking things apart', w * 0.05, h * 0.82)
    }
  }

  /** The code the AI chip writes, a line at a time. */
  private drawCode(ctx: CanvasRenderingContext2D, age: number) {
    const { width: w, height: h } = ctx.canvas
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(18, 19, 26, 0.85)'
    ctx.beginPath()
    ctx.roundRect(0, 0, w, h, h * 0.08)
    ctx.fill()
    ctx.font = `600 ${h * 0.12}px ${MONO}`
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    let budget = Math.floor((age - 1.4) * 22)
    for (const [i, line] of CODE.entries()) {
      if (budget <= 0) break
      ctx.fillStyle = i === 0 ? PALETTE.soft : PALETTE.paper
      ctx.fillText(line.slice(0, budget), w * 0.07, h * (0.2 + i * 0.2))
      budget -= line.length
    }
  }

  // ---- Signal ----

  private pressKey() {
    this.keySpring.v += 10
    this.send(0)
    this.spark(new Vector3(-3.2, 0.2, -1.7), 3)
  }

  /** Starts a signal at a distance along the path. */
  private send(from: number) {
    this.pulse = { from, head: from, fade: 1, startedAt: this.clock.value, reported: new Set() }
    this.uniforms.from.value = from
  }

  /** The distance along the trace closest to a point. */
  private distanceTo(point: Vector3) {
    let best = 0
    let bestDistance = Number.POSITIVE_INFINITY
    for (let i = 0; i <= 200; i++) {
      const u = i / 200
      const distance = this.trace.getPointAt(u).distanceTo(point)
      if (distance < bestDistance) {
        bestDistance = distance
        best = u * this.traceLength
      }
    }
    return best
  }

  /** The point on the whole path at distance `d`; the jack bridges the trace and the cable. */
  private pointAt(d: number, target = new Vector3()) {
    if (d <= this.traceLength)
      return target.copy(this.trace.getPointAt(Math.max(d, 0) / this.traceLength))
    const jack = d - this.traceLength
    if (jack < 0.9) {
      return target.lerpVectors(
        TRACE[TRACE.length - 1] as Vector3,
        this.cable.getPointAt(0),
        jack / 0.9,
      )
    }
    const u = Math.min((jack - 0.9) / this.cable.getLength(), 1)
    return target.copy(this.cable.getPointAt(u))
  }

  private updatePulse(dt: number, t: number) {
    const pulse = this.pulse
    if (pulse) {
      pulse.head += SIGNAL_SPEED * dt
      this.uniforms.head.value = pulse.head
      this.uniforms.fade.value = 1
      this.bead.visible = pulse.head < this.total
      this.pointAt(pulse.head, this.bead.position)
      this.bead.position.y += 0.05

      for (const station of STATIONS) {
        const at = this.stationAt.get(station) ?? 0
        if (pulse.head >= at && at >= pulse.from && !pulse.reported.has(station)) {
          pulse.reported.add(station)
          this.flashes.set(station, t)
          this.popLabel(station)
          if (station !== 'pin') this.bounce(station)
          if (station === 'server') {
            this.emitRing(SERVER.clone().setY(SERVER.y + 0.1), 1.4)
            this.replyAt = t + 0.25
          }
        }
      }
      for (const via of this.vias) {
        if (Math.abs(pulse.head - via.at) < SIGNAL_SPEED * dt + 0.01) {
          this.flashes.set('via', t)
          this.spark(via.mesh.position.clone(), 2)
        }
      }
      // Packets ride the cable a little apart.
      for (const [i, packet] of this.packets.entries()) {
        const d = pulse.head - i * 0.45
        packet.visible = d > this.traceLength + 0.9 && d < this.total
        if (packet.visible) {
          this.pointAt(d, packet.position)
          packet.rotation.set(t * 3 + i, t * 2, 0)
        }
      }
      if (pulse.head > this.total + 2) {
        this.pulse = null
      }
    } else {
      this.bead.visible = false
      for (const packet of this.packets) packet.visible = false
      this.uniforms.fade.value = Math.max(0, this.uniforms.fade.value - dt * 0.6)
    }

    // The server answers with a packet back down the cable to the jack.
    const back = t - this.replyAt
    const cableLength = this.cable.getLength()
    this.reply.visible = back > 0 && back * SIGNAL_SPEED < cableLength
    if (this.reply.visible) {
      const u = 1 - (back * SIGNAL_SPEED) / cableLength
      this.reply.position.copy(this.cable.getPointAt(Math.max(u, 0)))
      this.reply.rotation.set(-t * 3, t * 2, 0)
      if ((back + dt) * SIGNAL_SPEED >= cableLength) this.flashes.set('network', t)
    }
  }

  // ---- Building ----

  /** A flat strip along the trace, `width` wide, with its length in the U coordinate. */
  private ribbon(width: number, segments: number) {
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    const side = new Vector3()
    for (let i = 0; i <= segments; i++) {
      const u = i / segments
      const point = this.trace.getPointAt(u)
      const tangent = this.trace.getTangentAt(u)
      side.set(-tangent.z, 0, tangent.x).multiplyScalar(width / 2)
      positions.push(point.x + side.x, point.y, point.z + side.z)
      positions.push(point.x - side.x, point.y, point.z - side.z)
      uvs.push(u, 0, u, 1)
      if (i < segments) {
        const a = i * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices)
    return geometry
  }

  /** The board in cross-section: solder mask, copper, the fibre core, copper, solder mask. */
  private buildBoard() {
    const board = new Group()
    const layers = [
      { color: PALETTE.mask, height: 0.08 },
      { color: PALETTE.periwinkle, height: 0.04 },
      { color: PALETTE.edge, height: 0.34 },
      { color: PALETTE.periwinkle, height: 0.04 },
      { color: PALETTE.navy, height: 0.08 },
    ]
    let top = 0
    for (const layer of layers) {
      const slab = new Mesh(
        new BoxGeometry(BOARD.width, layer.height, BOARD.depth),
        toon(layer.color),
      )
      slab.position.y = top - layer.height / 2
      slab.receiveShadow = true
      board.add(slab)
      top -= layer.height
    }
    // Fibre weave showing in the cut faces of the core.
    const weave = new BoxGeometry(0.02, 0.26, 0.04)
    const weaveMaterial = toon(PALETTE.muted)
    for (let i = 0; i < 40; i++) {
      const strand = new Mesh(weave, weaveMaterial)
      const along = -BOARD.width / 2 + 0.2 + (i % 20) * ((BOARD.width - 0.4) / 19)
      if (i < 20) strand.position.set(along, -0.29, BOARD.depth / 2 + 0.01)
      else
        strand.position.set(BOARD.width / 2 + 0.01, -0.29, -BOARD.depth / 2 + 0.2 + (i - 20) * 0.31)
      strand.rotation.y = i < 20 ? 0 : Math.PI / 2
      board.add(strand)
    }
    this.world.add(board)
    this.register(board, 'board', false)

    // Mounting holes with screws, one of them already out.
    const head = new CylinderGeometry(0.17, 0.17, 0.07, 16)
    const slot = new BoxGeometry(0.24, 0.02, 0.04)
    const hole = new TorusGeometry(0.2, 0.035, 6, 20).rotateX(Math.PI / 2)
    const metal = toon(PALETTE.lilac)
    const dark = toon(PALETTE.night)
    const corners = [
      [-4.1, -2.9],
      [4.1, -2.9],
      [-4.1, 2.9],
      [4.1, 2.9],
    ] as const
    for (const [i, [x, z]] of corners.entries()) {
      const ring = new Mesh(hole, toon(PALETTE.periwinkle))
      ring.position.set(x, 0.01, z)
      this.world.add(ring)
      if (i === 2) continue
      const screw = new Group()
      screw.position.set(x, 0.035, z)
      screw.add(new Mesh(head, metal))
      const cut = new Mesh(slot, dark)
      cut.position.y = 0.04
      cut.rotation.y = i
      screw.add(cut)
      this.world.add(screw)
    }
    const loose = new Group()
    const looseInner = new Group()
    const thread = new Mesh(new CylinderGeometry(0.06, 0.04, 0.4, 8).translate(0, -0.2, 0), metal)
    const looseHead = new Mesh(head, metal)
    const looseCut = new Mesh(slot, dark)
    looseCut.position.y = 0.04
    looseInner.add(thread, looseHead, looseCut)
    looseInner.rotation.z = Math.PI / 2
    loose.position.set(-3.3, 0.17, 2.6)
    loose.add(looseInner)
    this.world.add(loose)
    this.register(loose, 'screw')
    this.screw = { group: looseInner, spin: { x: 0, v: 0 }, hop: { x: 0, v: 0 } }
  }

  /** Component outlines, reference names and the board name, printed on the solder mask. */
  private buildSilkscreen() {
    const scale = 120
    const canvas = document.createElement('canvas')
    canvas.width = BOARD.width * scale
    canvas.height = BOARD.depth * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas unavailable')
    const px = (x: number) => (x + BOARD.width / 2) * scale
    const pz = (z: number) => (z + BOARD.depth / 2) * scale
    ctx.strokeStyle = PALETTE.soft
    ctx.fillStyle = PALETTE.soft
    ctx.lineWidth = 4
    const outline = (x: number, z: number, w: number, d: number, label: string) => {
      ctx.strokeRect(px(x - w / 2), pz(z - d / 2), w * scale, d * scale)
      ctx.font = `600 ${0.2 * scale}px "Bricolage Grotesque", system-ui, sans-serif`
      ctx.fillText(label, px(x - w / 2), pz(z - d / 2) - 10)
    }
    outline(-3.2, -1.7, 1.2, 1.2, 'SW1')
    outline(-0.6, -0.45, 1.4, 1.4, 'U1')
    outline(1.6, 0.25, 1.7, 1.7, 'U2')
    outline(3.9, 1.6, 1.1, 1.0, 'J1')
    outline(-0.6, 1.4, 0.7, 0.5, 'Y1')
    for (const [i, x] of [-2.4, -1.9].entries()) outline(x, 0.8, 0.4, 0.9, `C${i + 1}`)
    for (const [i, x] of [0.9, 1.3, 1.7, 2.1].entries()) outline(x, -1.9, 0.25, 0.6, `R${i + 1}`)
    ctx.font = `700 ${0.3 * scale}px "Bricolage Grotesque", system-ui, sans-serif`
    ctx.fillText('boylin0 · rev A', px(-4.2), pz(2.95))
    // Pin 1 markers and a polarity mark.
    ctx.beginPath()
    ctx.arc(px(-1.4), pz(-1.25), 8, 0, Math.PI * 2)
    ctx.arc(px(0.65), pz(-0.7), 8, 0, Math.PI * 2)
    ctx.fill()
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    const print = new Mesh(
      new PlaneGeometry(BOARD.width, BOARD.depth).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
    )
    print.position.y = 0.002
    this.world.add(print)
  }

  private buildTraces() {
    const base = new Color(PALETTE.periwinkle)
    const glow = new Color(PALETTE.paper)
    const hot = new Color(PALETTE.paper)
    const material = (start: number, length: number, color: Color) =>
      new ShaderMaterial({
        vertexShader: TRACE_VERTEX,
        fragmentShader: TRACE_FRAGMENT,
        uniforms: {
          uTime: this.clock,
          uSway: { value: 0 },
          uHead: this.uniforms.head,
          uFrom: this.uniforms.from,
          uFade: this.uniforms.fade,
          uStart: { value: start },
          uLength: { value: length },
          uBase: { value: color },
          uGlow: { value: glow },
          uHot: { value: hot },
        },
      })
    const trace = new Mesh(this.ribbon(0.16, 300), material(0, this.traceLength, base))
    // Drawn after the silkscreen, which is transparent and would otherwise cover it.
    trace.material.transparent = true
    trace.material.side = DoubleSide
    trace.renderOrder = 1
    this.world.add(trace)

    const cableMaterial = material(
      this.traceLength + 0.9,
      this.cable.getLength(),
      new Color(PALETTE.edge),
    )
    cableMaterial.uniforms.uSway = this.uniforms.sway
    const cable = new Mesh(new TubeGeometry(this.cable, 80, 0.08, 8, false), cableMaterial)
    cable.castShadow = true
    this.world.add(cable)
    this.register(cable, 'cable', false)

    // Vias where the trace turns, which spark as the signal passes.
    const via = new TorusGeometry(0.08, 0.025, 6, 14).rotateX(Math.PI / 2)
    const viaMaterial = toon(PALETTE.lilac)
    for (const index of [1, 2, 5, 6, 9, 10]) {
      const corner = TRACE[index] as Vector3
      const mesh = new Mesh(via, viaMaterial)
      mesh.position.set(corner.x, TRACE_Y + 0.01, corner.z)
      this.world.add(mesh)
      this.vias.push({ mesh, at: this.distanceTo(corner) })
    }
    // Pads left bare under every part, seen when the board comes apart.
    const padMaterial = toon(PALETTE.periwinkle)
    for (const [x, z, w, d] of [
      [-0.6, -0.45, 1.0, 1.0],
      [1.6, 0.25, 1.25, 1.25],
      [-3.2, -1.7, 0.6, 0.6],
    ] as const) {
      const pad = new Mesh(new BoxGeometry(w, 0.02, d), padMaterial)
      pad.position.set(x, 0.01, z)
      this.world.add(pad)
    }
  }

  /** A key switch with its cap, stem and spring, standing on two pins. */
  private buildKey() {
    const group = new Group()
    group.position.set(-3.2, 0, -1.7)
    const housingMaterial = toon(PALETTE.navy)
    const base = new Mesh(new RoundedBoxGeometry(0.85, 0.22, 0.85, 2, 0.04), housingMaterial)
    base.position.y = 0.11
    base.castShadow = true
    group.add(base)
    // Corner posts leave the sides open, so the spring shows.
    for (const [x, z] of [
      [-0.36, -0.36],
      [0.36, -0.36],
      [-0.36, 0.36],
      [0.36, 0.36],
    ] as const) {
      const post = new Mesh(new BoxGeometry(0.12, 0.3, 0.12), housingMaterial)
      post.position.set(x, 0.37, z)
      group.add(post)
    }
    const coil: Vector3[] = []
    for (let i = 0; i <= 80; i++) {
      const a = (i / 80) * Math.PI * 2 * 5
      coil.push(new Vector3(Math.cos(a) * 0.17, (i / 80) * 0.32, Math.sin(a) * 0.17))
    }
    const spring = new Mesh(
      new TubeGeometry(new CatmullRomCurve3(coil), 160, 0.018, 4, false),
      toon(PALETTE.lilac),
    )
    spring.position.y = 0.22
    group.add(spring)
    const stemMaterial = toon(PALETTE.cobalt)
    this.stem.add(new Mesh(new BoxGeometry(0.28, 0.3, 0.08), stemMaterial))
    this.stem.add(new Mesh(new BoxGeometry(0.08, 0.3, 0.28), stemMaterial))
    group.add(this.stem)

    const cap = new Mesh(new RoundedBoxGeometry(1.0, 0.42, 1.0, 3, 0.12), toon(PALETTE.ink))
    cap.castShadow = true
    const { texture } = textTexture('K', { size: 160, color: PALETTE.navy, padding: 0.25 })
    const legend = new Mesh(
      new PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: texture, transparent: true }),
    )
    legend.position.y = 0.215
    this.keyCap.add(cap, legend)
    group.add(this.keyCap)

    // The two switch pins, down through the board.
    const pin = new CylinderGeometry(0.035, 0.035, 0.5, 6)
    const pinMaterial = toon(PALETTE.soft)
    for (const x of [0.25, 0.42]) {
      const mesh = new Mesh(pin, pinMaterial)
      mesh.position.set(x, -0.15, 0.43)
      group.add(mesh)
    }
    this.world.add(group)
    this.register(group, 'key')
    this.addPart(group, 0.6)
    return spring
  }

  private buildChips() {
    const chip = (x: number, z: number, size: number, name: Station) => {
      const group = new Group()
      group.position.set(x, 0, z)
      const body = new Mesh(new RoundedBoxGeometry(size, 0.18, size, 2, 0.03), toon(PALETTE.dusk))
      body.position.y = 0.11
      body.castShadow = true
      group.add(body)
      const leg = new BoxGeometry(0.06, 0.05, 0.16)
      const legMaterial = toon(PALETTE.lilac)
      const count = Math.round(size * 7)
      for (let side = 0; side < 4; side++) {
        for (let i = 0; i < count; i++) {
          const along = -size / 2 + ((i + 0.5) * size) / count
          const mesh = new Mesh(leg, legMaterial)
          const out = size / 2 + 0.06
          if (side < 2) mesh.position.set(along, 0.04, side ? out : -out)
          else {
            mesh.position.set(side === 2 ? out : -out, 0.04, along)
            mesh.rotation.y = Math.PI / 2
          }
          group.add(mesh)
        }
      }
      const dot = new Mesh(new CylinderGeometry(0.05, 0.05, 0.01, 10), toon(PALETTE.muted))
      dot.position.set(-size / 2 + 0.15, 0.205, -size / 2 + 0.15)
      group.add(dot)
      this.world.add(group)
      this.register(group, name)
      this.bounces.set(name, { group, spring: { x: 0, v: 0 } })
      this.addPart(group, name === 'firmware' ? 0.9 : 1.1)
      return group
    }

    const mcu = chip(-0.6, -0.45, 1.0, 'firmware')
    this.chipGroups.firmware = mcu
    const { texture } = textTexture('MCU', { size: 64, color: PALETTE.muted })
    const mark = new Mesh(
      new PlaneGeometry(0.6, 0.22).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: texture, transparent: true }),
    )
    mark.position.y = 0.205
    mcu.add(mark)

    // The processor wears a heatsink and a fan.
    const cpu = chip(1.6, 0.25, 1.25, 'kernel')
    this.chipGroups.kernel = cpu
    const finMaterial = toon(PALETTE.muted)
    for (let i = 0; i < 7; i++) {
      const fin = new Mesh(new BoxGeometry(1.1, 0.28, 0.04), finMaterial)
      fin.position.set(0, 0.34, -0.5 + i * (1 / 6))
      fin.castShadow = true
      cpu.add(fin)
    }
    const fan = new Group()
    fan.position.y = 0.55
    const frame = new Mesh(
      new TorusGeometry(0.42, 0.05, 6, 24).rotateX(Math.PI / 2),
      toon(PALETTE.navy),
    )
    const hub = new Mesh(new CylinderGeometry(0.1, 0.1, 0.06, 12), toon(PALETTE.navy))
    const blades = new Group()
    const blade = new BoxGeometry(0.32, 0.02, 0.12).translate(0.2, 0, 0)
    const bladeMaterial = toon(PALETTE.lilac)
    for (let i = 0; i < 5; i++) {
      const mesh = new Mesh(blade, bladeMaterial)
      mesh.rotation.set(0.35, (i / 5) * Math.PI * 2, 0)
      blades.add(mesh)
    }
    fan.add(frame, hub, blades)
    cpu.add(fan)
    const fanHit = new Mesh(
      new CylinderGeometry(0.46, 0.46, 0.1, 16),
      new MeshBasicMaterial({ visible: false }),
    )
    fanHit.position.y = 0.55
    const fanGroup = new Group()
    fanGroup.add(fanHit)
    cpu.add(fanGroup)
    this.register(fanGroup, 'fan', false)
    this.fans.push({ blades, speed: 0, boostUntil: 0 })

    // Activity and power lights beside the chips.
    for (const [x, z, station] of [
      [-0.6, 0.55, 'firmware'],
      [1.6, 1.35, 'kernel'],
      [-3.9, -0.6, 'power'],
    ] as const) {
      const material = toon(PALETTE.navy, { emissive: PALETTE.cobalt, emissiveIntensity: 0 })
      const led = new Mesh(new BoxGeometry(0.16, 0.08, 0.1), material)
      led.position.set(x, 0.04, z)
      this.world.add(led)
      this.leds.push({ material, station })
    }
  }

  private buildPassives() {
    const capBody = new CylinderGeometry(0.17, 0.17, 0.5, 14).translate(0, 0.25, 0)
    const capTop = new CylinderGeometry(0.15, 0.15, 0.02, 14)
    for (const [i, x] of [-2.4, -1.9].entries()) {
      const group = new Group()
      group.position.set(x, 0, 0.8)
      const body = new Mesh(capBody, toon(PALETTE.navy))
      body.castShadow = true
      const top = new Mesh(capTop, toon(PALETTE.lilac))
      top.position.y = 0.51
      const stripe = new Mesh(new BoxGeometry(0.06, 0.48, 0.02), toon(PALETTE.lilac))
      stripe.position.set(0, 0.25, 0.17)
      group.add(body, top, stripe)
      this.world.add(group)
      this.register(group, `part-cap-${i}`)
      this.bounces.set(`part-cap-${i}`, { group, spring: { x: 0, v: 0 } })
      this.addPart(group, 0.7)
    }

    const resistor = new RoundedBoxGeometry(0.18, 0.12, 0.45, 2, 0.04)
    const band = new BoxGeometry(0.2, 0.13, 0.04)
    const bandColors = [PALETTE.cobalt, PALETTE.paper, PALETTE.navy]
    for (const [i, x] of [0.9, 1.3, 1.7, 2.1].entries()) {
      const group = new Group()
      group.position.set(x, 0.06, -1.9)
      group.add(new Mesh(resistor, toon(PALETTE.soft)))
      for (const [k, z] of [-0.1, 0, 0.1].entries()) {
        const mesh = new Mesh(band, toon(bandColors[(k + i) % 3] as string))
        mesh.position.z = z
        group.add(mesh)
      }
      this.world.add(group)
      this.register(group, `part-res-${i}`)
      this.bounces.set(`part-res-${i}`, { group, spring: { x: 0, v: 0 } })
      this.addPart(group, 0.4)
    }

    // The clock crystal, a small metal can.
    const crystal = new Group()
    crystal.position.set(-0.6, 0, 1.4)
    const can = new Mesh(new RoundedBoxGeometry(0.55, 0.18, 0.32, 2, 0.08), toon(PALETTE.lilac))
    can.position.y = 0.09
    can.castShadow = true
    crystal.add(can)
    this.world.add(crystal)
    this.register(crystal, 'part-crystal')
    this.bounces.set('part-crystal', { group: crystal, spring: { x: 0, v: 0 } })
    this.addPart(crystal, 0.5)
  }

  private buildJackAndServer() {
    const jack = new Group()
    jack.position.set(3.9, 0, 1.6)
    const shell = new Mesh(new RoundedBoxGeometry(0.9, 0.55, 0.8, 2, 0.04), toon(PALETTE.lilac))
    shell.position.y = 0.28
    shell.castShadow = true
    const mouth = new Mesh(new BoxGeometry(0.04, 0.3, 0.5), toon(PALETTE.night))
    mouth.position.set(0.46, 0.25, 0)
    jack.add(shell, mouth)
    for (const z of [-0.28, 0.28]) {
      const material = toon(PALETTE.navy, { emissive: PALETTE.cobalt, emissiveIntensity: 0 })
      const led = new Mesh(new BoxGeometry(0.04, 0.08, 0.12), material)
      led.position.set(0.46, 0.48, z)
      jack.add(led)
      this.leds.push({ material, station: 'network' })
    }
    this.world.add(jack)
    this.register(jack, 'network')
    this.bounces.set('network', { group: jack, spring: { x: 0, v: 0 } })
    this.addPart(jack, 0.5)

    // A small server on its own floating pad, its front toward the camera.
    const server = new Group()
    server.position.copy(SERVER)
    const pad = new Mesh(new RoundedBoxGeometry(1.8, 0.25, 1.8, 2, 0.06), toon(PALETTE.edge))
    pad.position.y = -0.125
    pad.receiveShadow = true
    const tower = new Mesh(new RoundedBoxGeometry(1.1, 2.0, 1.1, 2, 0.08), toon(PALETTE.navy))
    tower.position.y = 1.0
    tower.castShadow = true
    server.add(pad, tower)
    const bay = new RoundedBoxGeometry(0.9, 0.22, 0.06, 1, 0.02)
    const bayMaterial = toon(PALETTE.dusk)
    const ledGeometry = new BoxGeometry(0.08, 0.06, 0.02)
    for (let i = 0; i < 4; i++) {
      const y = 1.6 - i * 0.32
      const front = i === 1 ? new Group() : server
      const mesh = new Mesh(bay, bayMaterial)
      mesh.position.set(0, y, 0.56)
      front.add(mesh)
      const material = toon(PALETTE.navy, { emissive: PALETTE.cobalt, emissiveIntensity: 0 })
      const led = new Mesh(ledGeometry, material)
      led.position.set(0.34, y, 0.6)
      front.add(led)
      this.serverLeds.push(material)
      if (i === 1) {
        server.add(front)
        this.drawer = { mesh: front, spring: { x: 0, v: 0 }, openUntil: 0 }
      }
    }
    // A fan grille on top.
    const blades = new Group()
    blades.position.y = 2.03
    const blade = new BoxGeometry(0.36, 0.02, 0.1).translate(0.18, 0, 0)
    const bladeMaterial = toon(PALETTE.periwinkle)
    for (let i = 0; i < 4; i++) {
      const mesh = new Mesh(blade, bladeMaterial)
      mesh.rotation.set(0.3, (i / 4) * Math.PI * 2, 0)
      blades.add(mesh)
    }
    const grille = new Mesh(
      new TorusGeometry(0.42, 0.04, 6, 24).rotateX(Math.PI / 2),
      toon(PALETTE.edge),
    )
    grille.position.y = 2.03
    server.add(blades, grille)
    this.fans.push({ blades, speed: 0, boostUntil: 0 })
    // The cable plugs into the back.
    const port = new Mesh(new BoxGeometry(0.3, 0.2, 0.1), toon(PALETTE.night))
    port.position.set(-0.15, 1.2, 0.56)
    server.add(port)
    this.world.add(server)
    this.register(server, 'server', false)
  }

  /** A screwdriver left on the board, since it is still being taken apart. */
  private buildProps() {
    const group = new Group()
    group.position.set(-2.3, 0.1, 2.5)
    const inner = new Group()
    const handle = new Mesh(
      new CylinderGeometry(0.1, 0.1, 0.7, 8).rotateZ(Math.PI / 2),
      toon(PALETTE.cobalt),
    )
    handle.castShadow = true
    const grip = new Mesh(
      new CylinderGeometry(0.105, 0.105, 0.3, 8).rotateZ(Math.PI / 2),
      toon(PALETTE.deep),
    )
    grip.position.x = -0.1
    const shaft = new Mesh(
      new CylinderGeometry(0.03, 0.03, 0.8, 6).rotateZ(Math.PI / 2),
      toon(PALETTE.lilac),
    )
    shaft.position.x = 0.75
    shaft.castShadow = true
    const tip = new Mesh(new BoxGeometry(0.08, 0.02, 0.06), toon(PALETTE.lilac))
    tip.position.x = 1.18
    inner.add(handle, grip, shaft, tip)
    group.add(inner)
    group.rotation.y = 0.5
    this.world.add(group)
    this.register(group, 'driver')
    this.driver = { group: inner, roll: { x: 0, v: 0 } }
  }

  /** Name tags above each stop on the way, joined to their part by a thin line. */
  private buildLabels() {
    const spots: Record<Station, Vector3> = {
      pin: new Vector3(-4.3, 1.0, -0.9),
      firmware: new Vector3(-0.6, 1.25, -0.45),
      kernel: new Vector3(1.6, 1.6, 0.25),
      network: new Vector3(3.9, 1.35, 1.6),
      server: new Vector3(SERVER.x - 0.9, SERVER.y + 3.0, SERVER.z + 0.9),
    }
    // Where each leader line ends on its part.
    const anchors: Record<Station, Vector3> = {
      pin: new Vector3(-3.0, 0.05, -1.27),
      firmware: new Vector3(-0.6, 0.25, -0.45),
      kernel: new Vector3(1.6, 0.7, 0.25),
      network: new Vector3(3.9, 0.6, 1.6),
      server: new Vector3(SERVER.x - 0.3, SERVER.y + 2.05, SERVER.z + 0.3),
    }
    const lineMaterial = new LineBasicMaterial({ color: PALETTE.muted })
    for (const station of STATIONS) {
      const spot = spots[station]
      const { texture, aspect } = textTexture(station, {
        size: 72,
        color: PALETTE.ink,
        background: PALETTE.navy,
        padding: 0.45,
      })
      const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false }))
      const size = new Vector3(0.5 * aspect, 0.5, 1)
      sprite.scale.copy(size)
      sprite.position.copy(spot)
      sprite.renderOrder = 10
      const holder = new Group()
      holder.add(sprite)
      this.world.add(holder)
      this.register(holder, `label-${station}`, false)
      this.labels.set(station, { sprite, size, pop: { x: 0, v: 0 } })
      const line = new Line(
        new BufferGeometry().setFromPoints([spot.clone().setY(spot.y - 0.25), anchors[station]]),
        lineMaterial,
      )
      this.world.add(line)
    }
  }

  // ---- Effects ----

  private addPart(group: Group, lift: number) {
    this.parts.push({
      group,
      lift,
      spring: { x: 0, v: 0 },
      phase: this.parts.length * 0.13,
      y: group.position.y,
    })
  }

  private bounce(name: string) {
    const entry = this.bounces.get(name)
    if (entry) entry.spring.v += 5
  }

  private popLabel(station: Station) {
    const label = this.labels.get(station)
    if (label) label.pop.v += 8
  }

  private spark(at: Vector3, count: number) {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2
      this.sparks.emit({
        position: at.clone(),
        velocity: new Vector3(Math.cos(angle) * 2, 1.5 + this.random() * 1.5, Math.sin(angle) * 2),
        life: 0.35 + this.random() * 0.2,
        gravity: 6,
        spin: 12,
      })
    }
  }

  private emitRing(at: Vector3, grow: number) {
    this.rings.emit({ position: at, life: 0.7, scale: 1, grow })
  }

  private updateParts(dt: number, t: number) {
    const exploded = t < this.explodeUntil
    for (const part of this.parts) {
      const apart = exploded && t > this.explodedAt + part.phase ? part.lift : 0
      const target = Math.max(apart, this.lifted.get(part.group) ?? 0)
      step(part.spring, target, 7, 0.45, dt)
    }
    for (const entry of this.bounces.values()) step(entry.spring, 0, 16, 0.25, dt)
    // Each part sits on its pad, lifted while the board is apart and hopping when poked.
    for (const part of this.parts) {
      let hop = 0
      for (const entry of this.bounces.values()) {
        if (entry.group === part.group) hop = Math.max(0, entry.spring.x) * 0.04
      }
      part.group.position.y = part.y + part.spring.x + hop
    }

    for (const [i, fan] of this.fans.entries()) {
      const target = t < fan.boostUntil ? 30 : i === 0 ? 8 : 5
      fan.speed += (target - fan.speed) * Math.min(dt * 3, 1)
      fan.blades.rotation.y += fan.speed * dt
    }

    step(this.drawer.spring, t < this.drawer.openUntil ? 1 : 0, 9, 0.6, dt)
    this.drawer.mesh.position.z = this.drawer.spring.x * 0.5

    step(this.screw.spin, 0, 2, 0.8, dt)
    step(this.screw.hop, 0, 12, 0.3, dt)
    this.screw.group.rotation.x += this.screw.spin.x * dt
    this.screw.group.position.y = Math.max(0, this.screw.hop.x * 0.05)
    step(this.driver.roll, 0, 3, 0.5, dt)
    this.driver.group.rotation.x += this.driver.roll.x * dt

    for (const [station, label] of this.labels) {
      step(label.pop, 0, 14, 0.3, dt)
      const flashed = t - (this.flashes.get(station) ?? -10)
      label.sprite.scale.copy(label.size).multiplyScalar(1 + label.pop.x * 0.03)
      ;(label.sprite.material as SpriteMaterial).color.set(
        flashed < 0.4 ? PALETTE.soft : PALETTE.paper,
      )
    }
  }

  private updateLights(t: number) {
    for (const led of this.leds) {
      if (led.station === 'power') {
        led.material.emissiveIntensity = 0.9 + Math.sin(t * 2) * 0.1
        continue
      }
      const since = t - (this.flashes.get(led.station) ?? -10)
      // Blinks a few times after the signal passes.
      led.material.emissiveIntensity = since < 0.6 ? (Math.sin(since * 40) > 0 ? 1.2 : 0.2) : 0.1
    }
    const since = t - (this.flashes.get('server') ?? -10)
    for (const [i, material] of this.serverLeds.entries()) {
      const idle = Math.sin(t * (1.3 + i * 0.7) + i) > 0.6 ? 0.8 : 0.15
      material.emissiveIntensity = since < 0.9 ? (Math.sin(since * 30 + i) > 0 ? 1.3 : 0.2) : idle
    }
  }
}
