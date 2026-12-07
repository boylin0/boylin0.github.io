import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshToonMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { PALETTE, toon, withWind } from '@/lib/scene/materials'
import { Particles } from '@/lib/scene/Particles'
import { FACING_CAMERA, Robot } from '@/lib/scene/Robot'
import { type Hit, type Shot, type Spring, Stage, step } from '@/lib/scene/Stage'
import type { WebGLCanvas } from '@/lib/scene/webgl'
import cheatEngineLogo from './logos/cheat-engine.svg?url'
import idaLogo from './logos/ida-pro.svg?url'
import ollyDbgLogo from './logos/ollydbg.svg?url'
import processHackerLogo from './logos/process-hacker.svg?url'
import reClassLogo from './logos/reclass-net.svg?url'
import { Cue, Screen, screenFont } from './story'

/** Tiles per side of the island; each tile is one unit. */
const SIZE = 8
const HALF = SIZE / 2
/** The pond takes the tiles inside this rectangle and spills over the right edge. */
const POND = { x0: 2, x1: 4, z0: -3, z1: -1 }
const ROBOT_SCALE = 0.5
const ROBOT_START = new Vector3(0.2, 0, 1)
/** The furthest the robot walks from the middle, so it stays on the tiles. */
const WALK_LIMIT = HALF - 0.45
/** Seconds before a collected coin comes back. */
const COIN_RESPAWN = 6
const CHEAT_CYCLE = 6
const UP = new Vector3(0, 1, 0)
/** Clouds drift from minus to plus this x and start over. */
const CLOUD_RANGE = 5
/** The birds circle the island at these distances. */
const BIRD_RADII = [4.6, 5.2]

/** Places that keep grass, flowers and the robot's path clear. */
const PROPS = {
  trees: [new Vector3(-2.6, 0, -2.4), new Vector3(-3.3, 0, 0.6)],
  crate: new Vector3(-1.4, 0, 1.7),
  lamp: new Vector3(-3.4, 0, 3.4),
  flag: new Vector3(3.4, 0, -0.3),
  sign: new Vector3(0.4, 0, -3.3),
  desk: new Vector3(0.6, 0, 1.6),
}

/** The beats of the story told beside the island, in the order the text tells them. */
const BEAT = { years: 0, flash: 1, losing: 2, memory: 3, cheats: 4 } as const
/** Where the robot sits at the computer, and the heading that faces its screen. */
const SEAT = new Vector3(PROPS.desk.x + 1.27, 0, PROPS.desk.z - 0.49)
const SEAT_FACING = Math.atan2(-1.27, 0.49)
/** The tile whose memory holds the score, and where the robot stands to read it. */
const SCORE_CELL = new Vector3(2.5, 0, 2.5)
const READ_SPOT = new Vector3(2.55, 0, 1.25)
const FLY_SPOT = new Vector3(1.9, 0, 1.1)
/** Where GAME OVER lands, in front of the desk. */
const GAME_OVER_SPOT = new Vector3(-0.8, 0, 2.7)
/** The tools that open a game's memory, floating over it while the robot reads the score. */
const TOOLS = [
  {
    logo: cheatEngineLogo,
    name: 'Cheat Engine',
    at: new Vector3(-0.9, 1.4, 1.5),
    body: PALETTE.cobalt,
  },
  { logo: ollyDbgLogo, name: 'OllyDbg', at: new Vector3(0.2, 1.4, 2.6), body: PALETTE.iris },
  { logo: idaLogo, name: 'IDA Pro', at: new Vector3(1.3, 1.4, 3.7), body: PALETTE.deep },
  {
    logo: processHackerLogo,
    name: 'Process Hacker',
    at: new Vector3(2.4, 1.4, 4.8),
    body: PALETTE.cobalt,
  },
  { logo: reClassLogo, name: 'ReClass.NET', at: new Vector3(3.26, 1.6, 0.43), body: PALETTE.iris },
]
/** Seconds into the memory beat before the first tool appears, and between the next ones. */
const TOOL_AT = 0.7
const TOOL_GAP = 0.35
/** Seconds into the losing beat when each heart is lost, and when the game ends. */
const HEART_LOSSES = [1.2, 1.7, 2.2]
const GAME_OVER_AT = 2.5
/** Seconds into the cheats beat before the tiles come back. */
const CHEAT_REBUILD_AT = 1.1
/** The camera's shot for each beat: close on the desk while playing, wider over the memory. */
const SHOTS: Shot[] = [
  { focus: new Vector3(1.2, 1.0, 1.4), span: 4.4 },
  { focus: new Vector3(1.2, 1.1, 1.4), span: 4.2 },
  { focus: new Vector3(0.3, 1.0, 2.2), span: 5.4 },
  { focus: new Vector3(2.0, 0.6, 2.0), span: 5.6 },
  { focus: new Vector3(1.4, 1.6, 1.4), span: 6.4 },
]
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'
const BYTES = '3F 00 78 A2 1C 9E 04 B7 5D 61 E0 2B 88 13 C4 7A'.split(' ')

const COINS = [
  new Vector3(-0.9, 0.62, -0.4),
  new Vector3(1.0, 0.62, -0.2),
  new Vector3(-2.1, 0.62, 2.6),
  new Vector3(-1.7, 2.45, -1.9),
  new Vector3(2.3, 3.05, 0.2),
]

const PLATFORMS = [
  { position: new Vector3(-1.7, 1.85, -1.9), width: 1.6 },
  { position: new Vector3(2.3, 2.45, 0.2), width: 1.3 },
]

const WATER_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

/** Banded water with drifting caustics, foam at the rim and rings where it was touched. */
const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uRipple;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0;
  float caustic = sin(p.x * 7.0 + uTime * 1.3 + sin(p.y * 5.0 - uTime)) *
    sin(p.y * 6.0 - uTime * 0.9 + sin(p.x * 4.0 + uTime * 0.7));
  vec3 color = mix(uDeep, uShallow, 0.45 + 0.3 * smoothstep(0.35, 0.8, caustic));

  float age = uTime - uRipple.z;
  float d = length(p - uRipple.xy);
  float ring = sin(d * 18.0 - age * 9.0) * exp(-age * 1.6) * smoothstep(age * 1.3 + 0.1, 0.0, d);
  color = mix(color, uFoam, smoothstep(0.3, 0.9, ring) * 0.7);

  float rim = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  float foam = smoothstep(0.07, 0.02, rim + sin(vUv.x * 40.0 + uTime * 2.0) * 0.008);
  color = mix(color, uFoam, foam * 0.8);

  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`

/** Streaks that run down the waterfall and thin out toward the bottom. */
const FALL_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uBoost;
uniform vec3 uWater;
uniform vec3 uFoam;
varying vec2 vUv;

float hash(float n) { return fract(sin(n) * 43758.5453); }

void main() {
  float column = floor(vUv.x * 9.0);
  float speed = 1.4 + hash(column) * 0.8 + uBoost;
  float streak = fract(vUv.y * 2.5 + uTime * speed + hash(column + 3.0));
  vec3 color = mix(uWater, uFoam, smoothstep(0.75, 0.95, streak));
  float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  float alpha = edge * smoothstep(0.0, 0.45, vUv.y) * 0.92;
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}
`

type Coin = { group: Group; spinner: Group; home: Vector3; takenAt: number | null }
type Bouncer = { group: Group; inner: Group; spring: Spring; phase: number; y: number }
type Cloud = {
  group: Group
  inner: Group
  squash: Spring
  speed: number
  scale: number
  boostUntil: number
}
type Bird = {
  group: Group
  wings: Group[]
  angle: number
  radius: number
  height: number
  boostUntil: number
}
type Drop = { coin: Group; velocity: Vector3; bounced: boolean; landedAt: number | null }

/**
 * A floating island built like a game level: a tiled top over layers of rock, a pond that
 * spills into a waterfall, trees, platforms and coins, with the avatar robot walking on it.
 * Every part answers a click in its own way.
 */
export class GameScene extends Stage {
  static create(container: HTMLElement, gl: WebGLCanvas, readTilt: () => [number, number]) {
    return Stage.boot(new GameScene(container, gl, readTilt))
  }

  private readonly robot: Robot
  private readonly tiles: InstancedMesh
  private readonly tileCenters: Vector3[] = []
  private readonly ripples: { x: number; z: number; at: number }[] = []
  private readonly coins: Coin[] = []
  private readonly trees: { group: Group; inner: Group; shake: Spring; dropAt: number }[] = []
  private readonly platforms: Bouncer[] = []
  private readonly islets: (Bouncer & { spin: Spring })[] = []
  private readonly clouds: Cloud[] = []
  private readonly birds: Bird[] = []
  private readonly gems: { group: Group; spin: Spring }[] = []
  private readonly drops: Drop[] = []
  private readonly planks: Mesh[] = []
  private readonly pads: Mesh[] = []
  private readonly fireflies: InstancedMesh
  private readonly fireflySeeds: Vector3[] = []

  private crate!: Bouncer
  private fence!: { inner: Group; wobble: Spring }
  private flag!: { cloth: Group; raise: Spring; raisedAt: number }
  private lamp!: { bulb: MeshToonMaterial; on: boolean; toggledAt: number }
  private sign!: {
    inner: Group
    shake: Spring
    context: CanvasRenderingContext2D
    texture: CanvasTexture
    text: string
    glitchUntil: number
  }
  private butterfly!: { group: Group; wings: Mesh[]; boostUntil: number }
  private fish!: { mesh: Mesh; jumpAt: number; nextAt: number }
  private underside!: { inner: Group; shake: Spring }
  private bridgeWaveAt = Number.NEGATIVE_INFINITY
  private fallBoost = { value: 0 }
  private ripple = { value: new Vector3(0, 0, -100) }

  private readonly bits: Particles
  private readonly dust: Particles
  private readonly sparkles: Particles
  private readonly leaves: Particles
  private readonly droplets: Particles
  private readonly confetti: Particles
  private readonly mist: Particles
  private readonly pebbles: Particles
  private readonly rings: Particles

  private collected = 0
  private beat = -1
  private beatAt = 0
  private story!: {
    monitor: Screen
    hearts: Cue[]
    heartRow: Group
    heartMaterial: MeshToonMaterial
    lost: number
    gameOver: Cue
    gameOverDrop: Spring
    memory: Spring
    memoryPlane: Mesh
    cell: Screen
    cellCue: Cue
    magnifier: Cue
    glasses: Cue
    tools: Cue[]
    lift: Spring
    trailAt: number
    rainAt: number
  }
  private counterBump: Spring = { x: 0, v: 0 }
  private mistAt = 0
  private crumbAt = 4
  private readonly matrix = new Matrix4()
  private readonly temp = new Vector3()

  private constructor(container: HTMLElement, gl: WebGLCanvas, readTilt: () => [number, number]) {
    super(container, gl, readTilt, { shadow: 9 })

    this.buildIsland()
    this.tiles = this.buildTiles()
    this.buildPond()
    this.buildGreenery()
    this.buildTrees()
    this.buildProps()
    this.buildSign()
    this.buildPlatformsAndCoins()
    this.buildIslets()
    this.buildSky()
    this.fireflies = this.buildFireflies()

    this.robot = new Robot({
      onTakeoff: (count) => this.throwCoins(count),
      onLand: (strength) => this.land(strength),
      onStep: () => this.puff(this.robot.position, 0.25, 2),
    })
    this.robot.scale.setScalar(ROBOT_SCALE)
    this.robot.position.copy(ROBOT_START)
    this.world.add(this.robot)
    this.register(this.robot, 'robot')
    this.buildStory()

    const disc = new CylinderGeometry(0.2, 0.2, 0.06, 18).rotateX(Math.PI / 2)
    const coinMaterials = [toon(PALETTE.cobalt), toon(PALETTE.soft), toon(PALETTE.soft)]
    this.bits = new Particles(this.world, disc, coinMaterials, 48)
    this.dust = new Particles(
      this.world,
      new SphereGeometry(0.2, 10, 8),
      toon(PALETTE.ink),
      16,
      true,
    )
    this.sparkles = new Particles(
      this.world,
      new OctahedronGeometry(0.13),
      new MeshBasicMaterial({ color: PALETTE.paper }),
      28,
    )
    const leaf = new PlaneGeometry(0.24, 0.15).rotateX(-Math.PI / 3)
    const leafMaterial = toon(PALETTE.cobalt)
    leafMaterial.side = DoubleSide
    this.leaves = new Particles(this.world, leaf, leafMaterial, 16)
    this.droplets = new Particles(
      this.world,
      new SphereGeometry(0.09, 8, 6),
      toon(PALETTE.soft),
      18,
    )
    const confettiMaterials = [toon(PALETTE.cobalt), toon(PALETTE.soft), toon(PALETTE.paper)]
    this.confetti = new Particles(
      this.world,
      new BoxGeometry(0.2, 0.03, 0.12),
      confettiMaterials,
      24,
    )
    this.mist = new Particles(
      this.world,
      new SphereGeometry(0.22, 10, 8),
      new MeshBasicMaterial({ color: PALETTE.ink, depthWrite: false }),
      14,
      true,
    )
    this.pebbles = new Particles(this.world, new DodecahedronGeometry(0.09), toon(PALETTE.edge), 10)
    this.rings = new Particles(
      this.world,
      new TorusGeometry(0.4, 0.03, 6, 32).rotateX(Math.PI / 2),
      new MeshBasicMaterial({ color: PALETTE.paper, depthWrite: false }),
      8,
      true,
    )

    this.tick(0, 0)
  }

  /** Room for the robot's highest jump anywhere on the island, the clouds and the birds. */
  protected reach() {
    const points: Vector3[] = []
    for (const x of [-WALK_LIMIT, WALK_LIMIT]) {
      for (const z of [-WALK_LIMIT, WALK_LIMIT]) points.push(new Vector3(x, 3.9, z))
    }
    for (const cloud of this.clouds) {
      for (const x of [-CLOUD_RANGE, CLOUD_RANGE]) {
        points.push(
          cloud.group.position
            .clone()
            .setX(x)
            .add(new Vector3(0, 0.9, 0)),
        )
      }
    }
    for (const bird of this.birds) {
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2
        const r = bird.radius + 0.3
        points.push(new Vector3(Math.cos(angle) * r, bird.height + 1.6, Math.sin(angle) * r))
        points.push(new Vector3(Math.cos(angle) * r, bird.height - 0.3, Math.sin(angle) * r))
      }
    }
    const { gameOver, magnifier, tools } = this.story
    for (const cue of [gameOver, magnifier, ...tools]) points.push(...cue.corners)
    // The robot flies a little while cheating, with its hearts over its head.
    points.push(FLY_SPOT.clone().setY(4.6))
    return points
  }

  pressDefault() {
    if (this.isRunning) this.robot.jump()
  }

  protected onHoldStart(hit: Hit | null) {
    if (!hit || hit.name === 'robot') this.robot.setCharging(true)
  }

  protected onHoldEnd() {
    this.robot.setCharging(false)
  }

  protected onPointer(clientX: number | null, clientY: number | null) {
    if (clientX === null || clientY === null) {
      this.robot.follow(null)
      return
    }
    const point = this.toPlane(clientX, clientY, 0)
    if (point) this.robot.follow(point)
  }

  protected onNudge(kick: number) {
    this.robot.nudge(kick)
  }

  protected onPress(hit: Hit | null, clientX: number, clientY: number) {
    if (!this.isRunning) return
    const t = this.clock.value
    const name = hit?.name ?? 'sky'
    const index = Number(name.split('-')[1])
    if (hit && name !== 'robot') this.robot.glance(hit.point)

    if (name === 'robot') {
      this.robot.jump()
    } else if (name === 'ground' && hit) {
      const x = Math.max(-WALK_LIMIT, Math.min(WALK_LIMIT, hit.point.x))
      const z = Math.max(-WALK_LIMIT, Math.min(WALK_LIMIT, hit.point.z))
      this.robot.walkTo(x, z)
      this.rippleTiles(hit.point.x, hit.point.z)
      this.rings.emit({ position: hit.point.clone().setY(0.04), life: 0.6, scale: 0.4, grow: 1.6 })
    } else if (name.startsWith('coin-')) {
      this.collect(index)
    } else if (name.startsWith('tree-')) {
      this.shakeTree(index)
    } else if (name === 'crate') {
      this.crate.spring.v -= 6
      this.popCoin(this.crate.group.position.clone().setY(0.9))
    } else if (name.startsWith('platform-')) {
      const platform = this.platforms[index]
      if (platform) {
        platform.spring.v -= 5
        this.sparkle(platform.group.position.clone().add(new Vector3(0, 0.2, 0)), 6)
      }
      this.robot.hop()
    } else if (name === 'pond' && hit) {
      this.splash(hit.point)
    } else if (name === 'waterfall') {
      this.fallBoost.value = 2.5
      this.splash(new Vector3(HALF + 0.3, -4.2, (POND.z0 + POND.z1) / 2), true)
    } else if (name === 'flag') {
      this.flag.raise.v += 4
      this.flag.raisedAt = t
      this.celebrate(PROPS.flag.clone().setY(2.3))
    } else if (name === 'lamp') {
      this.lamp.on = !this.lamp.on
      this.lamp.toggledAt = t
      this.sparkle(PROPS.lamp.clone().setY(1.45), 5)
    } else if (name === 'sign') {
      this.sign.shake.v += 9
      this.sign.glitchUntil = t + 0.7
      this.robot.startle()
    } else if (name === 'fence') {
      this.fence.wobble.v += 5
    } else if (name === 'bridge') {
      this.bridgeWaveAt = t
    } else if (name.startsWith('cloud-')) {
      const cloud = this.clouds[index]
      if (cloud) {
        cloud.squash.v -= 6
        cloud.boostUntil = t + 2.5
        for (let i = 0; i < 4; i++) {
          this.mist.emit({
            position: cloud.group.position.clone().add(this.jitter(0.6)),
            velocity: this.jitter(1.2),
            life: 0.7,
            scale: 0.8,
            grow: 0.8,
            drag: 2,
          })
        }
      }
    } else if (name.startsWith('bird-')) {
      const bird = this.birds[index]
      if (bird) bird.boostUntil = t + 2.2
    } else if (name === 'butterfly') {
      this.butterfly.boostUntil = t + 2
    } else if (name.startsWith('islet-')) {
      const islet = this.islets[index]
      if (islet) {
        islet.spin.v += 9
        islet.spring.v += 3
      }
    } else if (name === 'desk') {
      // Back to the old computer for another round.
      this.robot.walkTo(SEAT.x, SEAT.z)
      this.robot.facing = SEAT_FACING
      this.sparkle(PROPS.desk.clone().setY(1.3), 5)
    } else if (name.startsWith('gem-')) {
      const gem = this.gems[index]
      if (gem) {
        gem.spin.v += 18
        this.sparkle(gem.group.position, 6)
      }
    } else if (name === 'cliff' && hit) {
      // Bits of rock break off where the cliff was hit.
      for (let i = 0; i < 4; i++) {
        this.pebbles.emit({
          position: hit.point.clone().add(this.jitter(0.3)),
          velocity: new Vector3(hit.point.x * 0.2, 0.8, hit.point.z * 0.2),
          life: 1.2,
          gravity: 6,
          spin: 4,
        })
      }
      this.rippleTiles(hit.point.x, hit.point.z)
    } else if (name === 'underside') {
      this.underside.shake.v += 6
      for (let i = 0; i < 5; i++) this.crumb()
    } else {
      this.dropCoin(clientX, clientY)
    }
  }

  protected onCue(index: number) {
    const t = this.clock.value
    this.beat = index
    this.beatAt = t
    const story = this.story
    const robot = this.robot
    robot.sad = false
    robot.typing = false
    robot.facing = null
    this.lamp.on = true
    story.lost = 0
    story.trailAt = t
    story.rainAt = t
    this.setShot(SHOTS[index] ?? null)

    switch (index) {
      case BEAT.years:
      case BEAT.flash:
      case BEAT.losing:
        // At the computer the whole time, playing until the hearts run out.
        robot.walkTo(SEAT.x, SEAT.z)
        robot.facing = SEAT_FACING
        robot.typing = true
        break
      case BEAT.memory:
        robot.walkTo(READ_SPOT.x, READ_SPOT.z)
        robot.facing = Math.atan2(SCORE_CELL.x - READ_SPOT.x, SCORE_CELL.z - READ_SPOT.z)
        this.sign.glitchUntil = t + 1.5
        this.sign.shake.v += 9
        break
      case BEAT.cheats:
        robot.walkTo(FLY_SPOT.x, FLY_SPOT.z)
        robot.cheer()
        this.sparkle(SCORE_CELL.clone().setY(0.2), 12)
        this.rings.emit({ position: SCORE_CELL.clone().setY(0), life: 0.8, scale: 0.6, grow: 2.4 })
        break
    }
  }

  protected rest() {
    this.robot.position.copy(ROBOT_START)
    this.robot.rest()
    this.beat = -1
    this.robot.sad = false
    this.robot.facing = null
    const story = this.story
    for (const cue of [
      story.gameOver,
      story.cellCue,
      story.magnifier,
      story.glasses,
      ...story.hearts,
      ...story.tools,
    ]) {
      cue.set(false)
    }
    story.memory.x = story.memory.v = 0
    story.lift.x = story.lift.v = 0
    this.clock.value = 0
    this.collected = 0
    this.ripples.length = 0
    this.ripple.value.set(0, 0, -100)
    for (const coin of this.coins) {
      coin.takenAt = null
      coin.group.visible = true
    }
    for (const drop of this.drops) this.world.remove(drop.coin)
    this.drops.length = 0
    for (const pool of [
      this.bits,
      this.dust,
      this.sparkles,
      this.leaves,
      this.droplets,
      this.confetti,
      this.mist,
      this.pebbles,
      this.rings,
    ]) {
      pool.clear()
    }
    this.lamp.on = true
    this.flag.raise.x = 0
    this.flag.raise.v = 0
  }

  protected tick(dt: number, t: number) {
    const hoveredName = this.hovered?.userData.hit as string | undefined
    this.robot.hovered = hoveredName === 'robot'
    this.robot.update(dt)
    this.updateStory(dt, t)

    this.updateTiles(t)
    this.updateCoins(t)
    this.updateScenery(dt, t)
    this.updateSky(dt, t)
    this.updateCounter(dt, t)
    this.updateDrops(dt, t)

    // The waterfall throws up mist, and the underside drops a crumb now and then.
    this.fallBoost.value = Math.max(0, this.fallBoost.value - dt * 1.5)
    if (dt > 0 && t > this.mistAt) {
      this.mistAt = t + 0.16
      this.mist.emit({
        position: new Vector3(HALF + 0.25, -4.1, (POND.z0 + POND.z1) / 2 + (this.random() - 0.5)),
        velocity: new Vector3(0.3 + this.random() * 0.4, 0.5, (this.random() - 0.5) * 0.4),
        life: 1.2,
        scale: 0.7 + this.random() * 0.5,
        grow: 1.2,
        drag: 0.5,
      })
    }
    if (dt > 0 && t > this.crumbAt) {
      this.crumbAt = t + 3 + this.random() * 4
      this.crumb()
    }

    for (const pool of [
      this.bits,
      this.dust,
      this.sparkles,
      this.leaves,
      this.droplets,
      this.confetti,
      this.mist,
      this.pebbles,
      this.rings,
    ]) {
      pool.update(dt)
    }
  }

  // ---- Story ----

  /** The props the story brings in, beat by beat; each starts hidden. */
  private buildStory() {
    // A desk with an old computer, where it all started.
    const desk = new Group()
    desk.position.copy(PROPS.desk)
    desk.rotation.y = FACING_CAMERA
    desk.scale.setScalar(1.6)
    const wood = toon(PALETTE.edge)
    const top = new Mesh(new RoundedBoxGeometry(1.25, 0.08, 0.7, 2, 0.02), wood)
    top.position.y = 0.55
    top.castShadow = true
    desk.add(top)
    for (const x of [-0.55, 0.55]) {
      for (const z of [-0.28, 0.28]) {
        const leg = new Mesh(new BoxGeometry(0.06, 0.52, 0.06), wood)
        leg.position.set(x, 0.26, z)
        leg.castShadow = true
        desk.add(leg)
      }
    }
    const shell = toon(PALETTE.ink)
    const tube = new Mesh(new RoundedBoxGeometry(0.72, 0.6, 0.58, 3, 0.08), shell)
    tube.position.set(0, 0.92, -0.08)
    tube.castShadow = true
    desk.add(tube)
    const back = new Mesh(new RoundedBoxGeometry(0.5, 0.42, 0.3, 2, 0.06), shell)
    back.position.set(0, 0.9, -0.42)
    desk.add(back)
    const stand = new Mesh(new CylinderGeometry(0.12, 0.18, 0.06, 16), shell)
    stand.position.set(0, 0.62, -0.08)
    desk.add(stand)
    const monitor = new Screen(0.56, 0.42, 384)
    monitor.mesh.position.set(0, 0.93, 0.215)
    desk.add(monitor.mesh)
    const keyboard = new Mesh(new RoundedBoxGeometry(0.62, 0.04, 0.2, 2, 0.015), shell)
    keyboard.position.set(0, 0.61, 0.22)
    keyboard.castShadow = true
    desk.add(keyboard)
    const mouse = new Mesh(new SphereGeometry(0.05, 10, 8).scale(1, 0.5, 1.4), shell)
    mouse.position.set(0.44, 0.61, 0.22)
    desk.add(mouse)
    const light = new Mesh(
      new SphereGeometry(0.022, 8, 6),
      toon(PALETTE.cobalt, { emissive: PALETTE.cobalt, emissiveIntensity: 0.9 }),
    )
    light.position.set(0.26, 0.69, 0.215)
    desk.add(light)
    this.world.add(desk)
    this.register(desk, 'desk')

    // Three hearts over the robot's head, lost one by one.
    const heartShape = new Shape()
    heartShape.moveTo(0, -0.3)
    heartShape.bezierCurveTo(-0.05, -0.2, -0.35, -0.05, -0.35, 0.12)
    heartShape.bezierCurveTo(-0.35, 0.3, -0.12, 0.36, 0, 0.2)
    heartShape.bezierCurveTo(0.12, 0.36, 0.35, 0.3, 0.35, 0.12)
    heartShape.bezierCurveTo(0.35, -0.05, 0.05, -0.2, 0, -0.3)
    const heartGeometry = new ExtrudeGeometry(heartShape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    }).center()
    const heartMaterial = toon(PALETTE.soft, { emissive: PALETTE.cobalt, emissiveIntensity: 0 })
    const heartRow = new Group()
    heartRow.rotation.y = FACING_CAMERA
    const hearts: Cue[] = []
    for (const x of [-0.7, 0, 0.7]) {
      const heart = new Mesh(heartGeometry, heartMaterial)
      heart.position.x = x
      heartRow.add(heart)
      hearts.push(new Cue(heart, 1.1))
    }
    this.world.add(heartRow)

    // GAME OVER drops onto the front of the island.
    const gameOverGroup = new Group()
    gameOverGroup.position.copy(GAME_OVER_SPOT)
    gameOverGroup.rotation.y = FACING_CAMERA
    const sign = new Mesh(new RoundedBoxGeometry(2.1, 0.6, 0.14, 2, 0.06), toon(PALETTE.night))
    sign.position.y = 0.62
    sign.castShadow = true
    gameOverGroup.add(sign)
    for (const x of [-0.75, 0.75]) {
      const foot = new Mesh(new BoxGeometry(0.08, 0.34, 0.24), toon(PALETTE.edge))
      foot.position.set(x, 0.17, 0)
      gameOverGroup.add(foot)
    }
    const gameOverScreen = new Screen(1.96, 0.48, 384)
    gameOverScreen.mesh.position.set(0, 0.62, 0.075)
    gameOverScreen.update(0, (ctx) => {
      const { width, height } = ctx.canvas
      ctx.fillStyle = PALETTE.night
      ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = PALETTE.paper
      ctx.font = `700 ${height * 0.62}px ${MONO}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('GAME OVER', width / 2, height * 0.54)
    })
    gameOverGroup.add(gameOverScreen.mesh)
    this.world.add(gameOverGroup)

    // The memory under the tiles: one byte per tile, shown once the game is taken apart.
    const memoryCanvas = document.createElement('canvas')
    memoryCanvas.width = memoryCanvas.height = 512
    const memoryContext = memoryCanvas.getContext('2d')
    if (!memoryContext) throw new Error('2D canvas unavailable')
    memoryContext.fillStyle = PALETTE.navy
    memoryContext.fillRect(0, 0, 512, 512)
    memoryContext.font = `700 30px ${MONO}`
    memoryContext.textAlign = 'center'
    memoryContext.textBaseline = 'middle'
    const cellSize = 512 / SIZE
    for (let i = 0; i < SIZE; i++) {
      for (let j = 0; j < SIZE; j++) {
        memoryContext.strokeStyle = PALETTE.mask
        memoryContext.lineWidth = 3
        memoryContext.strokeRect(i * cellSize + 2, j * cellSize + 2, cellSize - 4, cellSize - 4)
        memoryContext.fillStyle = (i + j) % 3 === 0 ? PALETTE.paper : PALETTE.periwinkle
        const byte = BYTES[(i * 7 + j * 3) % BYTES.length] ?? '00'
        memoryContext.fillText(byte, (i + 0.5) * cellSize, (j + 0.5) * cellSize)
      }
    }
    const memoryTexture = new CanvasTexture(memoryCanvas)
    memoryTexture.colorSpace = SRGBColorSpace
    memoryTexture.anisotropy = 4
    const memoryPlane = new Mesh(
      new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: memoryTexture, toneMapped: false }),
    )
    memoryPlane.position.y = -0.2
    memoryPlane.visible = false
    this.world.add(memoryPlane)

    // The byte that holds the score, lit up, and a magnifying glass over it.
    const cell = new Screen(0.92, 0.92, 128)
    cell.mesh.rotation.x = -Math.PI / 2
    const cellGroup = new Group()
    cellGroup.position.copy(SCORE_CELL).setY(-0.18)
    cellGroup.add(cell.mesh)
    this.world.add(cellGroup)

    const magnifierGroup = new Group()
    magnifierGroup.position.copy(SCORE_CELL).setY(1.0)
    const lensRing = new Mesh(new TorusGeometry(0.34, 0.055, 8, 32), toon(PALETTE.lilac))
    lensRing.castShadow = true
    magnifierGroup.add(lensRing)
    const glass = new Mesh(
      new CircleGeometry(0.31, 28),
      new MeshBasicMaterial({ color: PALETTE.paper, transparent: true, opacity: 0.22 }),
    )
    magnifierGroup.add(glass)
    const handle = new Mesh(new CylinderGeometry(0.05, 0.06, 0.55, 10), toon(PALETTE.edge))
    handle.position.set(0.3, -0.5, 0)
    handle.rotation.z = 0.6
    magnifierGroup.add(handle)
    magnifierGroup.rotation.set(-0.9, FACING_CAMERA, 0, 'YXZ')
    this.world.add(magnifierGroup)

    // Shades for the robot once it cheats.
    const glassesGroup = new Group()
    const lensMaterial = toon(PALETTE.night)
    const bridge = new Mesh(new BoxGeometry(1.7, 0.08, 0.06), lensMaterial)
    bridge.position.set(0, 0.98, 0.75)
    glassesGroup.add(bridge)
    for (const x of [-0.42, 0.42]) {
      const lens = new Mesh(new RoundedBoxGeometry(0.62, 0.34, 0.08, 2, 0.06), lensMaterial)
      lens.position.set(x, 0.84, 0.76)
      glassesGroup.add(lens)
      const glint = new Mesh(
        new BoxGeometry(0.2, 0.04, 0.01),
        new MeshBasicMaterial({ color: PALETTE.soft }),
      )
      glint.position.set(x - 0.1, 0.92, 0.81)
      glint.rotation.z = 0.5
      glassesGroup.add(glint)
    }
    this.robot.wear(glassesGroup)

    // A block for each tool, its face turned to the camera.
    const slab = new RoundedBoxGeometry(1, 1, 0.26, 3, 0.08)
    const tools = TOOLS.map(({ logo, name, at, body }) => {
      const group = new Group()
      group.position.copy(at)
      group.rotation.y = FACING_CAMERA
      const block = new Mesh(slab, toon(body))
      block.castShadow = true
      const screen = new Screen(0.84, 0.84, 256)
      screen.mesh.position.z = 0.135
      const image = new Image()
      const draw = () => screen.update(0, (ctx) => this.drawTool(ctx, image, name, body), true)
      image.onload = draw
      image.src = logo
      draw()
      group.add(block, screen.mesh)
      this.world.add(group)
      return new Cue(group, 0.8)
    })

    this.story = {
      monitor,
      hearts,
      heartRow,
      heartMaterial,
      lost: 0,
      gameOver: new Cue(gameOverGroup, 1.2),
      gameOverDrop: { x: 0, v: 0 },
      memory: { x: 0, v: 0 },
      memoryPlane,
      cell,
      cellCue: new Cue(cellGroup),
      magnifier: new Cue(magnifierGroup, 1.8),
      glasses: new Cue(glassesGroup),
      tools,
      lift: { x: 0, v: 0 },
      trailAt: 0,
      rainAt: 0,
    }
  }

  private updateStory(dt: number, t: number) {
    const story = this.story
    const beat = this.beat
    const age = t - this.beatAt

    const gameOver = beat === BEAT.losing && age > GAME_OVER_AT
    if (gameOver && !story.gameOver.shown) {
      story.gameOverDrop.x = 3
      story.gameOverDrop.v = 0
      this.robot.sad = true
      this.robot.typing = false
      this.lamp.on = false
      this.lamp.toggledAt = t
    }
    story.gameOver.shown = gameOver
    step(
      story.memory,
      beat === BEAT.memory || (beat === BEAT.cheats && age < CHEAT_REBUILD_AT) ? 1 : 0,
      3,
      0.9,
      dt,
    )
    story.memoryPlane.visible = story.memory.x > 0.01
    story.cellCue.shown =
      beat === BEAT.memory || (beat === BEAT.cheats && age < CHEAT_REBUILD_AT + 0.3)
    story.magnifier.shown = beat === BEAT.memory
    story.glasses.shown = beat === BEAT.cheats && age > 0.5
    for (const [i, tool] of story.tools.entries()) {
      tool.shown = beat === BEAT.memory && age > TOOL_AT + i * TOOL_GAP
      const home = TOOLS[i]?.at
      if (home) tool.object.position.set(home.x, home.y + Math.sin(t * 1.4 + i * 2) * 0.08, home.z)
      tool.object.rotation.z = Math.sin(t * 0.9 + i) * 0.05
    }

    // Hearts: three while playing, lost one at a time, and back for good once cheating.
    const lost = beat === BEAT.losing ? HEART_LOSSES.filter((at) => age > at).length : 0
    for (; story.lost < lost; story.lost++) {
      const heart = story.hearts[story.lost]
      if (heart) {
        const at = this.world.worldToLocal(heart.object.getWorldPosition(new Vector3()))
        this.puff(at, 0.5, 5)
        this.sparkle(at, 4)
      }
      this.robot.startle()
    }
    for (const [i, heart] of story.hearts.entries()) {
      heart.shown =
        beat === BEAT.flash
          ? age > 1.6
          : (beat === BEAT.losing && i >= lost) || (beat === BEAT.cheats && age > 0.8)
      heart.object.rotation.y = Math.sin(t * 2 + i) * 0.3
    }
    story.heartMaterial.emissiveIntensity = beat === BEAT.cheats ? 0.6 + Math.sin(t * 6) * 0.2 : 0
    const head = this.world.worldToLocal(this.robot.headPosition(this.temp))
    story.heartRow.position.set(head.x, head.y + 0.75 + Math.sin(t * 3) * 0.05, head.z)

    for (const cue of [
      story.gameOver,
      story.cellCue,
      story.magnifier,
      story.glasses,
      ...story.hearts,
      ...story.tools,
    ]) {
      cue.update(dt)
    }
    step(story.gameOverDrop, 0, 6, 0.28, dt)
    story.gameOver.object.position.y = Math.max(story.gameOverDrop.x, -0.2)
    story.magnifier.object.position.set(
      SCORE_CELL.x + Math.sin(t * 1.1) * 0.12,
      1.0 + Math.sin(t * 1.7) * 0.08,
      SCORE_CELL.z + Math.cos(t * 0.9) * 0.1,
    )

    // Cheating: the robot floats on a trail of sparkles while coins rain on the island.
    step(story.lift, beat === BEAT.cheats && age > 0.6 ? 1.2 : 0, 3, 0.55, dt)
    this.robot.position.y = Math.max(story.lift.x, 0) * (1 + Math.sin(t * 2.2) * 0.07)
    if (beat === BEAT.cheats && dt > 0) {
      if (story.lift.x > 0.3 && t > story.trailAt) {
        story.trailAt = t + 0.09
        this.sparkles.emit({
          position: this.robot.position.clone().add(this.jitter(0.25)),
          velocity: new Vector3(0, -0.8, 0),
          life: 0.5,
          scale: 0.7,
        })
      }
      if (age > 0.8 && t > story.rainAt) {
        story.rainAt = t + 0.08
        this.bits.emit({
          position: new Vector3(
            FLY_SPOT.x - 0.8 + (this.random() - 0.5) * 4,
            4 + this.random(),
            FLY_SPOT.z + 0.4 + (this.random() - 0.5) * 4,
          ),
          velocity: new Vector3(0, -1, 0),
          life: 1.1,
          gravity: 6,
          spin: 8 + this.random() * 6,
        })
      }
      if (age > CHEAT_REBUILD_AT && age - dt <= CHEAT_REBUILD_AT) {
        this.flag.raise.v += 4
        this.flag.raisedAt = t
        this.celebrate(PROPS.flag.clone().setY(2.3))
      }
    }

    story.monitor.update(t, (ctx) => this.drawMonitor(ctx, beat, age, t))
    if (story.cellCue.object.visible) story.cell.update(t, (ctx) => this.drawCell(ctx, beat, t))
  }

  /** A tool block's face: a dark panel framed by the block, its logo, and its name. */
  private drawTool(
    ctx: CanvasRenderingContext2D,
    logo: HTMLImageElement,
    name: string,
    face: string,
  ) {
    const { width: w, height: h } = ctx.canvas
    ctx.fillStyle = face
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = PALETTE.navy
    ctx.beginPath()
    ctx.roundRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88, w * 0.1)
    ctx.fill()
    if (logo.complete && logo.naturalWidth) {
      const box = h * 0.56
      const scale = Math.min(box / logo.naturalWidth, box / logo.naturalHeight)
      const lw = logo.naturalWidth * scale
      const lh = logo.naturalHeight * scale
      ctx.drawImage(logo, (w - lw) / 2, h * 0.11 + (box - lh) / 2, lw, lh)
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = PALETTE.paper
    ctx.font = screenFont(name.length > 12 ? h * 0.095 : h * 0.11, 700)
    ctx.fillText(name, w / 2, h * 0.81)
  }

  /** The old computer's screen, which carries the story's score from start to end. */
  private drawMonitor(ctx: CanvasRenderingContext2D, beat: number, age: number, t: number) {
    const { width: w, height: h } = ctx.canvas
    ctx.fillStyle = PALETTE.night
    ctx.fillRect(0, 0, w, h)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    const blink = Math.floor(t * 2) % 2 === 0
    const heart = (x: number, y: number, size: number, full: boolean) => {
      ctx.beginPath()
      ctx.moveTo(x, y + size * 0.35)
      ctx.bezierCurveTo(
        x - size * 0.6,
        y - size * 0.1,
        x - size * 0.35,
        y - size * 0.6,
        x,
        y - size * 0.25,
      )
      ctx.bezierCurveTo(
        x + size * 0.35,
        y - size * 0.6,
        x + size * 0.6,
        y - size * 0.1,
        x,
        y + size * 0.35,
      )
      if (full) {
        ctx.fillStyle = PALETTE.soft
        ctx.fill()
      } else {
        ctx.strokeStyle = PALETTE.edge
        ctx.lineWidth = size * 0.08
        ctx.stroke()
      }
    }

    if (beat === BEAT.flash || beat === BEAT.losing) {
      // A browser running the game: it loads, then a tiny level plays with its score.
      ctx.fillStyle = PALETTE.dusk
      ctx.fillRect(0, 0, w, h * 0.14)
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = PALETTE.edge
        ctx.beginPath()
        ctx.arc(w * (0.06 + i * 0.05), h * 0.07, h * 0.025, 0, Math.PI * 2)
        ctx.fill()
      }
      const loading = beat === BEAT.flash ? Math.min(age / 1.6, 1) : 1
      if (loading < 1) {
        ctx.fillStyle = PALETTE.soft
        ctx.font = `700 ${h * 0.13}px ${MONO}`
        ctx.fillText(`LOADING ${Math.floor(loading * 100)}%`, w / 2, h * 0.45)
        ctx.fillStyle = PALETTE.mask
        ctx.fillRect(w * 0.15, h * 0.6, w * 0.7, h * 0.08)
        ctx.fillStyle = PALETTE.periwinkle
        ctx.fillRect(w * 0.15, h * 0.6, w * 0.7 * loading, h * 0.08)
      } else if (beat === BEAT.losing && age > GAME_OVER_AT) {
        ctx.fillStyle = blink ? PALETTE.paper : PALETTE.periwinkle
        ctx.font = `700 ${h * 0.17}px ${MONO}`
        ctx.fillText('GAME OVER', w / 2, h * 0.48)
        ctx.fillStyle = PALETTE.soft
        ctx.font = `600 ${h * 0.1}px ${MONO}`
        ctx.fillText('SCORE 120', w / 2, h * 0.72)
      } else {
        const play = beat === BEAT.flash ? age - 1.6 : age + 2
        ctx.fillStyle = PALETTE.iris
        ctx.fillRect(0, h * 0.86, w, h * 0.14)
        ctx.fillStyle = PALETTE.periwinkle
        ctx.fillRect(w * 0.28, h * 0.64, w * 0.18, h * 0.05)
        ctx.fillRect(w * 0.62, h * 0.5, w * 0.18, h * 0.05)
        const x = ((play * 0.3) % 1) * w
        const y = h * 0.86 - Math.abs(Math.sin(play * 4)) * h * 0.3
        ctx.fillStyle = PALETTE.paper
        ctx.fillRect(x - h * 0.05, y - h * 0.11, h * 0.1, h * 0.11)
        const lives = beat === BEAT.losing ? 3 - this.story.lost : 3
        for (let i = 0; i < 3; i++) heart(w * (0.08 + i * 0.09), h * 0.27, h * 0.12, i < lives)
        ctx.fillStyle = PALETTE.paper
        ctx.font = `700 ${h * 0.1}px ${MONO}`
        ctx.textAlign = 'right'
        const score = beat === BEAT.flash ? Math.min(Math.floor(Math.max(play, 0) * 40), 120) : 120
        ctx.fillText(String(score).padStart(6, '0'), w * 0.95, h * 0.27)
      }
    } else if (beat === BEAT.memory) {
      // The game seen as memory: the score's byte stands out.
      ctx.font = `600 ${h * 0.1}px ${MONO}`
      ctx.textAlign = 'left'
      for (let row = 0; row < 7; row++) {
        const address = (0x3f90 + row * 4).toString(16).toUpperCase()
        const bytes = Array.from(
          { length: 4 },
          (_, k) => BYTES[(row * 5 + k * 3) % BYTES.length] ?? '00',
        )
        if (row === 3) bytes[1] = '78'
        ctx.fillStyle = PALETTE.edge
        ctx.fillText(address, w * 0.05, h * (0.14 + row * 0.12))
        for (const [k, byte] of bytes.entries()) {
          const hit = row === 3 && k === 1
          if (hit) {
            ctx.fillStyle = PALETTE.cobalt
            ctx.fillRect(
              w * (0.33 + k * 0.16) - w * 0.01,
              h * (0.08 + row * 0.12),
              w * 0.13,
              h * 0.12,
            )
          }
          ctx.fillStyle = hit ? PALETTE.paper : PALETTE.periwinkle
          ctx.fillText(byte, w * (0.33 + k * 0.16), h * (0.14 + row * 0.12))
        }
      }
    } else if (beat === BEAT.cheats) {
      ctx.fillStyle = PALETTE.paper
      ctx.font = `700 ${h * 0.26}px ${MONO}`
      ctx.fillText('999999', w / 2, h * 0.42)
      for (let i = 0; i < 3; i++) heart(w * (0.32 + i * 0.12), h * 0.72, h * 0.13, true)
      ctx.fillStyle = PALETTE.soft
      ctx.font = `700 ${h * 0.12}px ${MONO}`
      ctx.fillText('∞', w * 0.72, h * 0.73)
    } else {
      // Booting up in the early 2010s.
      ctx.fillStyle = PALETTE.paper
      ctx.font = `700 ${h * 0.34}px ${MONO}`
      ctx.fillText('2010', w / 2, h * 0.42)
      ctx.fillStyle = PALETTE.periwinkle
      ctx.font = `600 ${h * 0.11}px ${MONO}`
      ctx.textAlign = 'left'
      ctx.fillText(
        `C:\\> ${'play'.slice(0, Math.floor(age * 4))}${blink ? '_' : ''}`,
        w * 0.2,
        h * 0.74,
      )
    }
    // Scan lines.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)'
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1.5)
  }

  /** The byte under the magnifying glass: the score, until a cheat rewrites it. */
  private drawCell(ctx: CanvasRenderingContext2D, beat: number, t: number) {
    const { width: w, height: h } = ctx.canvas
    const cheated = beat === BEAT.cheats
    ctx.fillStyle = cheated ? PALETTE.cobalt : PALETTE.deep
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = PALETTE.paper
    ctx.lineWidth = 4 + Math.sin(t * 6) * 2
    ctx.strokeRect(4, 4, w - 8, h - 8)
    ctx.fillStyle = PALETTE.paper
    ctx.font = `700 ${h * 0.36}px ${MONO}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(cheated ? 'FF' : '78', w / 2, h * 0.54)
  }

  // ---- Building ----

  /** The island under the tiles: layers of rock cut away like a cross-section, then a rocky tip. */
  private buildIsland() {
    const cliff = new Group()
    this.world.add(cliff)
    this.register(cliff, 'cliff', false)
    const layers = [
      { color: PALETTE.deep, top: -0.25, bottom: -0.55, inset: 0 },
      { color: PALETTE.edge, top: -0.55, bottom: -1.2, inset: 0.05 },
      { color: PALETTE.navy, top: -1.2, bottom: -1.85, inset: 0.18 },
      { color: PALETTE.edge, top: -1.85, bottom: -2.4, inset: 0.4 },
    ]
    for (const [i, layer] of layers.entries()) {
      const width = SIZE - layer.inset * 2
      const height = layer.top - layer.bottom
      const slab = new Mesh(
        new RoundedBoxGeometry(width, height, width, 2, Math.min(0.08, height / 3)),
        toon(layer.color),
      )
      slab.position.y = (layer.top + layer.bottom) / 2
      slab.receiveShadow = true
      slab.castShadow = i === 0
      cliff.add(slab)
      if (i > 0) {
        // A pale seam where two layers meet, sticking out a little.
        const seam = new Mesh(
          new BoxGeometry(width + 0.04, 0.04, width + 0.04),
          toon(PALETTE.lilac),
        )
        seam.position.y = layer.top - 0.02
        this.world.add(seam)
      }
    }

    // Stones bedded in the cut faces, and roots hanging from them.
    const stone = new DodecahedronGeometry(0.16)
    const stoneMaterial = toon(PALETTE.muted)
    for (let i = 0; i < 14; i++) {
      const face = i % 2 === 0
      const along = (this.random() - 0.5) * (SIZE - 1)
      const y = -0.7 - this.random() * 1.4
      const mesh = new Mesh(stone, stoneMaterial)
      const out = HALF - (y < -1.2 ? 0.18 : 0.05) + 0.02
      mesh.position.set(face ? out : along, y, face ? along : out)
      mesh.rotation.set(this.random() * 3, this.random() * 3, 0)
      mesh.scale.setScalar(0.6 + this.random() * 0.8)
      this.world.add(mesh)
    }
    const root = new CylinderGeometry(0.025, 0.012, 1, 4).translate(0, -0.5, 0)
    const rootMaterial = withWind(toon(PALETTE.periwinkle), this.clock, 0.08, true)
    for (let i = 0; i < 12; i++) {
      const face = i % 2 === 0
      const along = (this.random() - 0.5) * (SIZE - 1.5)
      if (face && along > POND.z0 - 0.5 && along < POND.z1 + 0.5) continue
      const mesh = new Mesh(root, rootMaterial)
      mesh.position.set(face ? HALF + 0.03 : along, -0.3, face ? along : HALF + 0.03)
      mesh.scale.set(1, 0.4 + this.random() * 0.9, 1)
      this.world.add(mesh)
    }

    // Gems in the rock, which spin and sparkle when clicked.
    const gemGeometry = new OctahedronGeometry(0.16)
    const gemMaterial = toon(PALETTE.soft, { emissive: PALETTE.cobalt, emissiveIntensity: 0.5 })
    const gemSpots = [
      new Vector3(HALF + 0.04, -1.0, 2.2),
      new Vector3(-1.6, -1.5, HALF - 0.1),
      new Vector3(1.4, -0.85, HALF + 0.04),
    ]
    for (const [i, spot] of gemSpots.entries()) {
      const group = new Group()
      group.position.copy(spot)
      const gem = new Mesh(gemGeometry, gemMaterial)
      gem.scale.set(1, 1.5, 1)
      group.add(gem)
      this.world.add(group)
      this.register(group, `gem-${i}`)
      this.gems.push({ group, spin: { x: 0, v: 0 } })
    }

    // The rocky tip that the island tapers into.
    const inner = new Group()
    const chunks = [
      { y: -2.8, r: 3.0, color: PALETTE.edge },
      { y: -3.8, r: 2.2, color: PALETTE.navy },
      { y: -4.7, r: 1.5, color: PALETTE.edge },
      { y: -5.5, r: 0.9, color: PALETTE.navy },
      { y: -6.1, r: 0.45, color: PALETTE.edge },
    ]
    for (const chunk of chunks) {
      const mesh = new Mesh(new DodecahedronGeometry(chunk.r), toon(chunk.color))
      mesh.position.set((this.random() - 0.5) * 0.6, chunk.y, (this.random() - 0.5) * 0.6)
      mesh.scale.y = 0.55
      mesh.rotation.y = this.random() * Math.PI
      inner.add(mesh)
    }
    const underside = new Group()
    underside.add(inner)
    this.world.add(underside)
    this.register(underside, 'underside', false)
    this.underside = { inner, shake: { x: 0, v: 0 } }
  }

  /** A checkerboard of bevelled tiles; the gaps show the darker layer beneath as grout. */
  private buildTiles() {
    const centers: Vector3[] = []
    for (let i = 0; i < SIZE; i++) {
      for (let j = 0; j < SIZE; j++) {
        const x = -HALF + 0.5 + i
        const z = -HALF + 0.5 + j
        if (x > POND.x0 && x < POND.x1 && z > POND.z0 && z < POND.z1) continue
        centers.push(new Vector3(x, -0.15, z))
      }
    }
    const material = toon(PALETTE.paper)
    const tiles = new InstancedMesh(
      new RoundedBoxGeometry(0.94, 0.3, 0.94, 2, 0.07),
      material,
      centers.length,
    )
    const light = new Color(PALETTE.periwinkle)
    const dark = new Color(PALETTE.iris)
    for (const [index, center] of centers.entries()) {
      const checker = (Math.floor(center.x + HALF) + Math.floor(center.z + HALF)) % 2 === 0
      tiles.setColorAt(index, checker ? light : dark)
      this.tileCenters.push(center)
    }
    tiles.receiveShadow = true
    tiles.castShadow = true
    this.world.add(tiles)
    this.register(tiles, 'ground', false)
    return tiles
  }

  private buildPond() {
    const width = POND.x1 - POND.x0
    const depth = POND.z1 - POND.z0
    const water = new Mesh(
      new PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        vertexShader: WATER_VERTEX,
        fragmentShader: WATER_FRAGMENT,
        uniforms: {
          uTime: this.clock,
          uRipple: this.ripple,
          uDeep: { value: new Color(PALETTE.cobalt) },
          uShallow: { value: new Color(PALETTE.periwinkle) },
          uFoam: { value: new Color(PALETTE.ink) },
        },
      }),
    )
    water.position.set((POND.x0 + POND.x1) / 2, -0.12, (POND.z0 + POND.z1) / 2)
    this.world.add(water)
    this.register(water, 'pond', false)

    // Lily pads drifting on the pond.
    const pad = new CylinderGeometry(0.22, 0.22, 0.03, 14, 1, false, 0.4, Math.PI * 1.8)
    const padMaterial = toon(PALETTE.soft)
    for (const [x, z] of [
      [2.6, -2.5],
      [3.3, -1.5],
    ] as const) {
      const mesh = new Mesh(pad, padMaterial)
      mesh.position.set(x, -0.09, z)
      mesh.userData.drift = this.random() * 6
      this.world.add(mesh)
      this.pads.push(mesh)
    }

    // A fish that leaps out of the pond now and then.
    const fish = new Mesh(
      new ConeGeometry(0.09, 0.32, 5).rotateZ(-Math.PI / 2),
      toon(PALETTE.paper),
    )
    fish.visible = false
    this.world.add(fish)
    this.fish = { mesh: fish, jumpAt: Number.NEGATIVE_INFINITY, nextAt: 5 }

    const fall = new Mesh(
      new PlaneGeometry(1.1, 4.3, 1, 1).rotateY(Math.PI / 2),
      new ShaderMaterial({
        vertexShader: WATER_VERTEX,
        fragmentShader: FALL_FRAGMENT,
        uniforms: {
          uTime: this.clock,
          uBoost: this.fallBoost,
          uWater: { value: new Color(PALETTE.periwinkle) },
          uFoam: { value: new Color(PALETTE.paper) },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    )
    fall.position.set(HALF + 0.06, -0.12 - 2.15, (POND.z0 + POND.z1) / 2)
    this.world.add(fall)
    this.register(fall, 'waterfall', false)
    // The lip where the pond pours over the edge.
    const lip = new Mesh(
      new CylinderGeometry(0.08, 0.08, 1.1, 10).rotateX(Math.PI / 2),
      toon(PALETTE.soft),
    )
    lip.position.set(HALF + 0.02, -0.12, (POND.z0 + POND.z1) / 2)
    this.world.add(lip)
  }

  /** Grass and flowers that sway in the wind, clear of the pond and the props. */
  private buildGreenery() {
    const spots: Vector3[] = []
    const clear = (x: number, z: number) => {
      if (x > POND.x0 - 0.15 && x < POND.x1 && z > POND.z0 - 0.15 && z < POND.z1 + 0.15) {
        return false
      }
      if (
        Object.values(PROPS)
          .flat()
          .some((p) => Math.hypot(p.x - x, p.z - z) < 0.55)
      )
        return false
      return Math.hypot(x - ROBOT_START.x, z - ROBOT_START.z) > 0.7
    }
    while (spots.length < 130) {
      const x = (this.random() - 0.5) * (SIZE - 0.4)
      const z = (this.random() - 0.5) * (SIZE - 0.4)
      if (clear(x, z)) spots.push(new Vector3(x, 0, z))
    }

    const blade = new ConeGeometry(0.045, 0.24, 3).translate(0, 0.12, 0)
    const grass = new InstancedMesh(
      blade,
      withWind(toon(PALETTE.paper), this.clock, 0.35),
      spots.length - 20,
    )
    const shades = [PALETTE.cobalt, PALETTE.deep, PALETTE.cobalt].map((c) => new Color(c))
    const rotation = new Quaternion()
    const scale = new Vector3()
    for (let i = 0; i < grass.count; i++) {
      const spot = spots[i] as Vector3
      rotation.setFromAxisAngle(UP, this.random() * Math.PI)
      scale.setScalar(0.7 + this.random() * 0.7)
      grass.setMatrixAt(i, this.matrix.compose(spot, rotation, scale))
      grass.setColorAt(i, shades[i % shades.length] as Color)
    }
    this.world.add(grass)

    const flowers = spots.slice(grass.count)
    const stems = new InstancedMesh(
      new CylinderGeometry(0.012, 0.012, 0.26, 4).translate(0, 0.13, 0),
      withWind(toon(PALETTE.lilac), this.clock, 0.35),
      flowers.length,
    )
    const heads = new InstancedMesh(
      new IcosahedronGeometry(0.065).translate(0, 0.28, 0),
      withWind(toon(PALETTE.paper), this.clock, 0.35),
      flowers.length,
    )
    const petals = [PALETTE.paper, PALETTE.soft, PALETTE.cobalt].map((c) => new Color(c))
    for (const [i, spot] of flowers.entries()) {
      this.matrix.compose(spot, rotation.identity(), scale.setScalar(1))
      stems.setMatrixAt(i, this.matrix)
      heads.setMatrixAt(i, this.matrix)
      heads.setColorAt(i, petals[i % petals.length] as Color)
    }
    this.world.add(stems, heads)

    // Pebbles scattered between the tiles.
    const pebble = new DodecahedronGeometry(0.08)
    const pebbleMaterial = toon(PALETTE.lilac)
    for (let i = 0; i < 9; i++) {
      const spot = spots[(i * 13) % spots.length] as Vector3
      const mesh = new Mesh(pebble, pebbleMaterial)
      mesh.position.set(spot.x + 0.12, 0.02, spot.z - 0.1)
      mesh.scale.set(1.2, 0.6, 1)
      mesh.castShadow = true
      this.world.add(mesh)
    }
  }

  private buildTrees() {
    const trunk = new CylinderGeometry(0.08, 0.13, 0.75, 6).translate(0, 0.375, 0)
    const trunkMaterial = toon(PALETTE.edge)
    const leafMaterials = [PALETTE.cobalt, PALETTE.deep].map((c) =>
      withWind(toon(c), this.clock, 0.05),
    )
    for (const [i, spot] of PROPS.trees.entries()) {
      const group = new Group()
      group.position.copy(spot)
      const inner = new Group()
      const stem = new Mesh(trunk, trunkMaterial)
      stem.castShadow = true
      inner.add(stem)
      for (const [k, [y, r]] of [
        [0.95, 0.58],
        [1.4, 0.45],
        [1.75, 0.28],
      ].entries()) {
        const canopy = new Mesh(new IcosahedronGeometry(r, 0), leafMaterials[k % 2])
        canopy.position.y = y as number
        canopy.rotation.y = this.random() * Math.PI
        canopy.castShadow = true
        inner.add(canopy)
      }
      group.add(inner)
      group.scale.setScalar(i === 0 ? 1.1 : 0.85)
      this.world.add(group)
      this.register(group, `tree-${i}`)
      this.trees.push({ group, inner, shake: { x: 0, v: 0 }, dropAt: Number.NEGATIVE_INFINITY })
    }
  }

  private buildProps() {
    // A crate that throws out a coin when knocked.
    const crateGroup = new Group()
    crateGroup.position.copy(PROPS.crate)
    const crateInner = new Group()
    const box = new Mesh(new RoundedBoxGeometry(0.62, 0.62, 0.62, 2, 0.05), toon(PALETTE.lilac))
    box.position.y = 0.31
    box.castShadow = true
    crateInner.add(box)
    const strapMaterial = toon(PALETTE.edge)
    for (const angle of [0, Math.PI / 2]) {
      const strap = new Mesh(new BoxGeometry(0.66, 0.08, 0.66), strapMaterial)
      strap.position.y = angle ? 0.48 : 0.14
      crateInner.add(strap)
    }
    // A mark on each face toward the camera.
    const markMaterial = toon(PALETTE.cobalt)
    for (const [x, z] of [
      [0.315, 0],
      [0, 0.315],
    ] as const) {
      const mark = new Mesh(new BoxGeometry(x ? 0.02 : 0.3, 0.2, z ? 0.02 : 0.3), markMaterial)
      mark.position.set(x, 0.31, z)
      crateInner.add(mark)
    }
    crateGroup.add(crateInner)
    this.world.add(crateGroup)
    this.register(crateGroup, 'crate')
    this.crate = { group: crateGroup, inner: crateInner, spring: { x: 0, v: 0 }, phase: 0, y: 0 }

    // A lamp post whose lantern flickers.
    const lampGroup = new Group()
    lampGroup.position.copy(PROPS.lamp)
    const post = new Mesh(
      new CylinderGeometry(0.04, 0.06, 1.3, 6).translate(0, 0.65, 0),
      toon(PALETTE.edge),
    )
    post.castShadow = true
    const bulb = toon(PALETTE.paper, { emissive: PALETTE.soft, emissiveIntensity: 1 })
    const lantern = new Mesh(new RoundedBoxGeometry(0.22, 0.26, 0.22, 2, 0.04), bulb)
    lantern.position.y = 1.43
    const cap = new Mesh(new ConeGeometry(0.2, 0.14, 4).rotateY(Math.PI / 4), toon(PALETTE.navy))
    cap.position.y = 1.63
    lampGroup.add(post, lantern, cap)
    this.world.add(lampGroup)
    this.register(lampGroup, 'lamp')
    this.lamp = { bulb, on: true, toggledAt: Number.NEGATIVE_INFINITY }

    // A goal flag whose cloth waves; clicking runs it up the pole.
    const flagGroup = new Group()
    flagGroup.position.copy(PROPS.flag)
    const pole = new Mesh(
      new CylinderGeometry(0.035, 0.045, 2.1, 6).translate(0, 1.05, 0),
      toon(PALETTE.ink),
    )
    pole.castShadow = true
    const knob = new Mesh(new SphereGeometry(0.08, 10, 8), toon(PALETTE.soft))
    knob.position.y = 2.15
    const base = new Mesh(new CylinderGeometry(0.2, 0.24, 0.12, 8), toon(PALETTE.navy))
    base.position.y = 0.06
    const cloth = new Group()
    const clothMaterial = toon(PALETTE.cobalt)
    clothMaterial.side = DoubleSide
    clothMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.clock
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.z += sin(position.x * 5.0 - uTime * 6.0) * position.x * 0.18;
        transformed.y += sin(position.x * 3.0 - uTime * 4.0) * position.x * 0.04;`,
      )
    }
    clothMaterial.customProgramCacheKey = () => 'flag'
    const sheet = new Mesh(new PlaneGeometry(0.8, 0.5, 12, 4).translate(0.4, 0, 0), clothMaterial)
    sheet.castShadow = true
    const stripe = new Mesh(
      new PlaneGeometry(0.8, 0.08, 12, 1).translate(0.4, 0, 0.001),
      toon(PALETTE.paper),
    )
    stripe.material.side = DoubleSide
    stripe.material.onBeforeCompile = clothMaterial.onBeforeCompile
    stripe.material.customProgramCacheKey = () => 'flag'
    cloth.add(sheet, stripe)
    cloth.rotation.y = -Math.PI / 4
    flagGroup.add(pole, knob, base, cloth)
    this.world.add(flagGroup)
    this.register(flagGroup, 'flag')
    this.flag = { cloth, raise: { x: 0, v: 0 }, raisedAt: Number.NEGATIVE_INFINITY }

    // A fence along the back-left edge.
    const fenceGroup = new Group()
    const fenceInner = new Group()
    const fenceMaterial = toon(PALETTE.lilac)
    for (let z = -3.8; z <= -0.4; z += 0.68) {
      const post = new Mesh(new BoxGeometry(0.08, 0.5, 0.08), fenceMaterial)
      post.position.set(-3.85, 0.25, z)
      post.castShadow = true
      fenceInner.add(post)
    }
    for (const y of [0.18, 0.38]) {
      const rail = new Mesh(new BoxGeometry(0.04, 0.05, 3.5), fenceMaterial)
      rail.position.set(-3.85, y, -2.1)
      rail.castShadow = true
      fenceInner.add(rail)
    }
    fenceGroup.add(fenceInner)
    this.world.add(fenceGroup)
    this.register(fenceGroup, 'fence', false)
    this.fence = { inner: fenceInner, wobble: { x: 0, v: 0 } }

    // A rope bridge to the small island on the left.
    const bridge = new Group()
    const plankGeometry = new BoxGeometry(0.22, 0.05, 0.7)
    const plankMaterial = toon(PALETTE.lilac)
    const from = new Vector3(-HALF, -0.08, 2.1)
    const to = new Vector3(-5.9, -0.42, 2.1)
    for (let i = 0; i < 7; i++) {
      const u = (i + 0.5) / 7
      const plank = new Mesh(plankGeometry, plankMaterial)
      plank.position.lerpVectors(from, to, u)
      plank.position.y -= Math.sin(u * Math.PI) * 0.25
      plank.userData.y = plank.position.y
      plank.userData.u = u
      plank.castShadow = true
      bridge.add(plank)
      this.planks.push(plank)
    }
    const ropeMaterial = toon(PALETTE.edge)
    for (const side of [-0.36, 0.36]) {
      const rope = new Mesh(new CylinderGeometry(0.015, 0.015, 2.0, 4), ropeMaterial)
      rope.position.set((from.x + to.x) / 2, (from.y + to.y) / 2 + 0.05, from.z + side)
      rope.rotation.z = Math.PI / 2 - Math.atan2(from.y - to.y, from.x - to.x) + Math.PI
      bridge.add(rope)
    }
    this.world.add(bridge)
    this.register(bridge, 'bridge', false)
  }

  /** A sign at the back that shows the coin counter, which runs away as with a cheat on. */
  private buildSign() {
    const group = new Group()
    group.position.copy(PROPS.sign)
    group.rotation.y = FACING_CAMERA
    const inner = new Group()
    const postMaterial = toon(PALETTE.edge)
    for (const x of [-1.05, 1.05]) {
      const post = new Mesh(new BoxGeometry(0.08, 1.2, 0.08), postMaterial)
      post.position.set(x, 0.6, -0.04)
      post.castShadow = true
      inner.add(post)
    }
    const board = new Mesh(new RoundedBoxGeometry(2.5, 0.78, 0.12, 2, 0.05), toon(PALETTE.navy))
    board.position.y = 1.15
    board.castShadow = true
    inner.add(board)
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 192
    const context = canvas.getContext('2d')
    if (!context) throw new Error('2D canvas unavailable')
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    const face = new Mesh(
      new PlaneGeometry(2.34, 0.7),
      new MeshBasicMaterial({ map: texture, toneMapped: false }),
    )
    face.position.set(0, 1.15, 0.065)
    inner.add(face)
    group.add(inner)
    this.world.add(group)
    this.register(group, 'sign')
    this.sign = { inner, shake: { x: 0, v: 0 }, context, texture, text: '', glitchUntil: 0 }
  }

  private buildPlatformsAndCoins() {
    for (const [i, { position, width }] of PLATFORMS.entries()) {
      const group = new Group()
      group.position.copy(position)
      const inner = new Group()
      const top = new Mesh(
        new RoundedBoxGeometry(width, 0.22, 0.8, 2, 0.06),
        toon(PALETTE.periwinkle),
      )
      top.castShadow = true
      top.receiveShadow = true
      const under = new Mesh(
        new RoundedBoxGeometry(width - 0.15, 0.22, 0.65, 2, 0.06),
        toon(PALETTE.deep),
      )
      under.position.y = -0.2
      under.castShadow = true
      inner.add(top, under)
      group.add(inner)
      this.world.add(group)
      this.register(group, `platform-${i}`)
      this.platforms.push({ group, inner, spring: { x: 0, v: 0 }, phase: i * 2.1, y: position.y })
    }

    const disc = new CylinderGeometry(0.26, 0.26, 0.08, 24).rotateX(Math.PI / 2)
    const rim = [
      toon(PALETTE.cobalt),
      toon(PALETTE.soft, { emissive: PALETTE.cobalt, emissiveIntensity: 0.15 }),
      toon(PALETTE.soft, { emissive: PALETTE.cobalt, emissiveIntensity: 0.15 }),
    ]
    const slot = new BoxGeometry(0.07, 0.24, 0.1)
    const slotMaterial = toon(PALETTE.cobalt)
    for (const [i, home] of COINS.entries()) {
      const group = new Group()
      group.position.copy(home)
      const spinner = new Group()
      const coin = new Mesh(disc, rim)
      coin.castShadow = true
      spinner.add(coin, new Mesh(slot, slotMaterial))
      group.add(spinner)
      this.world.add(group)
      this.register(group, `coin-${i}`)
      this.coins.push({ group, spinner, home, takenAt: null })
    }
  }

  private buildIslets() {
    const specs = [
      { position: new Vector3(-6.5, -0.4, 2.1), size: 1.5, tree: true },
      { position: new Vector3(1.8, 2.3, -6.2), size: 1.0, tree: false },
    ]
    for (const [i, spec] of specs.entries()) {
      const group = new Group()
      group.position.copy(spec.position)
      const inner = new Group()
      const top = new Mesh(
        new RoundedBoxGeometry(spec.size, 0.25, spec.size, 2, 0.06),
        toon(PALETTE.periwinkle),
      )
      top.position.y = -0.125
      top.receiveShadow = true
      const rock = new Mesh(new DodecahedronGeometry(spec.size * 0.62), toon(PALETTE.navy))
      rock.position.y = -0.55
      rock.scale.y = 0.7
      inner.add(top, rock)
      if (spec.tree) {
        const trunk = new Mesh(
          new CylinderGeometry(0.05, 0.07, 0.4, 5).translate(0, 0.2, 0),
          toon(PALETTE.edge),
        )
        const canopy = new Mesh(
          new IcosahedronGeometry(0.3, 0),
          withWind(toon(PALETTE.cobalt), this.clock, 0.05),
        )
        canopy.position.y = 0.55
        trunk.position.set(0.25, 0, -0.2)
        canopy.position.x = 0.25
        canopy.position.z = -0.2
        trunk.castShadow = canopy.castShadow = true
        inner.add(trunk, canopy)
      } else {
        // A coin sitting on the tiny island, out of reach.
        const coin = new Mesh(
          new CylinderGeometry(0.18, 0.18, 0.06, 18).rotateX(Math.PI / 2),
          toon(PALETTE.soft),
        )
        coin.position.y = 0.35
        inner.add(coin)
      }
      group.add(inner)
      this.world.add(group)
      this.register(group, `islet-${i}`, false)
      this.islets.push({
        group,
        inner,
        spring: { x: 0, v: 0 },
        spin: { x: 0, v: 0 },
        phase: i * 1.7,
        y: spec.position.y,
      })
    }
  }

  private buildSky() {
    const puff = new IcosahedronGeometry(1, 1)
    const cloudMaterial = toon(PALETTE.ink)
    const specs = [
      { x: -2, y: 3.4, z: -4.5, speed: 0.35, scale: 0.8 },
      { x: 3, y: 2.6, z: -5.5, speed: 0.25, scale: 0.6 },
      { x: -4, y: -3.4, z: 4.5, speed: 0.3, scale: 0.7 },
    ]
    for (const [i, spec] of specs.entries()) {
      const group = new Group()
      group.position.set(spec.x, spec.y, spec.z)
      const inner = new Group()
      for (const [x, y, r] of [
        [0, 0, 0.7],
        [0.75, -0.1, 0.55],
        [-0.7, -0.12, 0.5],
        [0.3, 0.35, 0.5],
      ] as const) {
        const ball = new Mesh(puff, cloudMaterial)
        ball.position.set(x, y, 0)
        ball.scale.set(r, r * 0.8, r)
        inner.add(ball)
      }
      group.add(inner)
      group.userData.unframed = true
      this.world.add(group)
      this.register(group, `cloud-${i}`, false)
      this.clouds.push({
        group,
        inner,
        squash: { x: 0, v: 0 },
        speed: spec.speed,
        scale: spec.scale,
        boostUntil: 0,
      })
    }

    const wing = new PlaneGeometry(0.34, 0.12).translate(0.17, 0, 0)
    const birdMaterial = toon(PALETTE.ink)
    birdMaterial.side = DoubleSide
    for (let i = 0; i < 2; i++) {
      const group = new Group()
      const body = new Mesh(new ConeGeometry(0.06, 0.26, 4).rotateX(Math.PI / 2), birdMaterial)
      const wings = [1, -1].map((side) => {
        const pivot = new Group()
        const mesh = new Mesh(wing, birdMaterial)
        mesh.rotation.x = -Math.PI / 2
        mesh.scale.x = side
        pivot.add(mesh)
        return pivot
      })
      group.add(body, ...wings)
      group.userData.unframed = true
      this.world.add(group)
      this.register(group, `bird-${i}`)
      this.birds.push({
        group,
        wings,
        angle: i * Math.PI,
        radius: BIRD_RADII[i] ?? 4.6,
        height: 2.8 + i * 0.6,
        boostUntil: 0,
      })
    }

    const butterfly = new Group()
    const wingGeometry = new PlaneGeometry(0.12, 0.1).translate(0.06, 0, 0)
    const wingMaterial = toon(PALETTE.paper)
    wingMaterial.side = DoubleSide
    const wings = [1, -1].map((side) => {
      const mesh = new Mesh(wingGeometry, wingMaterial)
      mesh.scale.x = side
      butterfly.add(mesh)
      return mesh
    })
    butterfly.userData.unframed = true
    this.world.add(butterfly)
    this.register(butterfly, 'butterfly')
    this.butterfly = { group: butterfly, wings, boostUntil: 0 }
  }

  /** Fireflies that drift over the island and twinkle. */
  private buildFireflies() {
    const count = 14
    const mesh = new InstancedMesh(
      new SphereGeometry(0.045, 6, 4),
      new MeshBasicMaterial({ color: PALETTE.paper }),
      count,
    )
    for (let i = 0; i < count; i++) {
      this.fireflySeeds.push(
        new Vector3(
          (this.random() - 0.5) * (SIZE - 1),
          0.4 + this.random() * 1.6,
          (this.random() - 0.5) * (SIZE - 1),
        ),
      )
    }
    this.world.add(mesh)
    return mesh
  }

  // ---- Effects ----

  private jitter(amount: number) {
    return new Vector3(
      (this.random() - 0.5) * amount,
      (this.random() - 0.5) * amount,
      (this.random() - 0.5) * amount,
    )
  }

  private rippleTiles(x: number, z: number) {
    this.ripples.push({ x, z, at: this.clock.value })
    if (this.ripples.length > 3) this.ripples.shift()
  }

  private puff(at: Vector3, strength: number, count: number) {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2
      const speed = (0.6 + this.random()) * strength * 2
      this.dust.emit({
        position: new Vector3(at.x, 0.08, at.z),
        velocity: new Vector3(
          Math.cos(angle) * speed,
          0.4 + this.random() * 0.4,
          Math.sin(angle) * speed,
        ),
        life: 0.5 + this.random() * 0.3,
        scale: 0.6 + strength,
        grow: 0.8,
        drag: 3,
      })
    }
  }

  private sparkle(at: Vector3, count: number) {
    for (let i = 0; i < count; i++) {
      this.sparkles.emit({
        position: at.clone().add(this.jitter(0.3)),
        velocity: this.jitter(3).add(new Vector3(0, 1.2, 0)),
        life: 0.5 + this.random() * 0.3,
        spin: 8,
        drag: 2.5,
      })
    }
  }

  private throwCoins(count: number) {
    const head = this.world.worldToLocal(this.robot.headPosition())
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + this.random() * 0.5
      this.bits.emit({
        position: head.clone(),
        velocity: new Vector3(
          Math.cos(angle) * 1.6,
          4 + this.random() * 1.5,
          Math.sin(angle) * 1.6,
        ),
        life: 1 + this.random() * 0.3,
        gravity: 14,
        spin: 10 + this.random() * 6,
      })
    }
    this.bump(count)
  }

  private land(strength: number) {
    this.puff(this.robot.position, Math.min(strength, 1.2) * 0.6, 8)
    this.rippleTiles(this.robot.position.x, this.robot.position.z)
    this.rings.emit({
      position: this.robot.position.clone().setY(0.05),
      life: 0.55,
      scale: 0.6,
      grow: 1.8 * strength,
    })
  }

  private bump(coins: number) {
    this.collected += coins
    this.counterBump.v += 6
  }

  private collect(index: number) {
    const coin = this.coins[index]
    if (!coin || coin.takenAt !== null) return
    coin.takenAt = this.clock.value
    const at = coin.group.position.clone()
    this.sparkle(at, 8)
    this.rings.emit({ position: at, life: 0.5, scale: 0.4, grow: 1.5 })
    this.bits.emit({
      position: at,
      velocity: new Vector3(0, 3.5, 0),
      life: 0.6,
      gravity: 6,
      spin: 25,
    })
    this.bump(1)
    this.robot.cheer()
  }

  private popCoin(at: Vector3) {
    this.bits.emit({
      position: at,
      velocity: new Vector3((this.random() - 0.5) * 0.8, 6, (this.random() - 0.5) * 0.8),
      life: 1.1,
      gravity: 12,
      spin: 18,
    })
    this.sparkle(at, 4)
    this.bump(1)
  }

  private shakeTree(index: number) {
    const tree = this.trees[index]
    if (!tree) return
    tree.shake.v += 7
    for (let i = 0; i < 7; i++) {
      this.leaves.emit({
        position: tree.group.position
          .clone()
          .add(new Vector3(0, 1.2, 0))
          .add(this.jitter(1)),
        velocity: new Vector3((this.random() - 0.5) * 1.5, 0.5, (this.random() - 0.5) * 1.5),
        life: 1.6 + this.random() * 0.6,
        gravity: 1.2,
        spin: 4 + this.random() * 4,
        drag: 1.2,
      })
    }
    // A coin falls out, but not on every shake.
    if (this.clock.value - tree.dropAt > 3) {
      tree.dropAt = this.clock.value
      this.popCoin(tree.group.position.clone().add(new Vector3(0.3, 1.4, 0.3)))
    }
  }

  private splash(at: Vector3, big = false) {
    if (!big) {
      // The ripple uniform is in the pond's 0 to 2 UV space.
      this.ripple.value.set(
        ((at.x - POND.x0) / (POND.x1 - POND.x0)) * 2,
        ((POND.z1 - at.z) / (POND.z1 - POND.z0)) * 2,
        this.clock.value,
      )
      this.fish.jumpAt = this.clock.value
      this.fish.nextAt = this.clock.value + 6
    }
    const origin = big ? at : at.clone().setY(-0.05)
    for (let i = 0; i < (big ? 12 : 8); i++) {
      const angle = this.random() * Math.PI * 2
      this.droplets.emit({
        position: origin.clone(),
        velocity: new Vector3(Math.cos(angle) * 1.4, 3 + this.random() * 2, Math.sin(angle) * 1.4),
        life: 0.7,
        gravity: 12,
      })
    }
    if (!big) this.rings.emit({ position: origin, life: 0.7, scale: 0.3, grow: 1.4 })
  }

  private celebrate(at: Vector3) {
    for (let i = 0; i < 16; i++) {
      this.confetti.emit({
        position: at.clone(),
        velocity: new Vector3(
          (this.random() - 0.5) * 3,
          3 + this.random() * 2,
          (this.random() - 0.5) * 3,
        ),
        life: 1.6 + this.random() * 0.5,
        gravity: 4,
        spin: 6 + this.random() * 6,
        drag: 1.5,
      })
    }
    this.robot.cheer()
  }

  private crumb() {
    this.pebbles.emit({
      position: new Vector3((this.random() - 0.5) * 0.8, -6.2, (this.random() - 0.5) * 0.8),
      velocity: new Vector3(0, -0.5, 0),
      life: 1.4,
      gravity: 5,
      spin: 3,
    })
  }

  /** Drops a coin from the sky onto the island below a point on screen. */
  private dropCoin(clientX: number, clientY: number) {
    const point = this.toPlane(clientX, clientY, 0)
    if (!point || this.drops.length > 4) return
    point.x = Math.max(-WALK_LIMIT, Math.min(WALK_LIMIT, point.x))
    point.z = Math.max(-WALK_LIMIT, Math.min(WALK_LIMIT, point.z))
    const source = this.coins[0]
    if (!source) return
    const coin = source.spinner.clone()
    coin.position.set(point.x, 6, point.z)
    this.world.add(coin)
    this.drops.push({ coin, velocity: new Vector3(0, -2, 0), bounced: false, landedAt: null })
    this.robot.glance(point)
  }

  // ---- Updating ----

  private updateTiles(t: number) {
    for (const [index, center] of this.tileCenters.entries()) {
      let offset = 0
      for (const ripple of this.ripples) {
        const age = t - ripple.at
        const distance = Math.hypot(center.x - ripple.x, center.z - ripple.z)
        const wave = age * 6 - distance
        if (wave > 0 && wave < 2.5) offset -= Math.sin(wave * 2.5) * 0.12 * Math.exp(-age * 1.4)
      }
      // Opening the game up shrinks the tiles in a wave from the robot, down to the memory.
      const memory = this.story.memory.x
      const distance = Math.hypot(
        center.x - this.robot.position.x,
        center.z - this.robot.position.z,
      )
      const open = Math.min(Math.max(memory * 1.8 - distance * 0.12, 0), 1)
      const width = 1 - open * 0.82
      this.temp.set(center.x, center.y + offset - open * 0.06, center.z)
      this.matrix.makeScale(width, 1 - open * 0.5, width).setPosition(this.temp)
      this.tiles.setMatrixAt(index, this.matrix)
    }
    this.tiles.instanceMatrix.needsUpdate = true
  }

  private updateCoins(t: number) {
    for (const [i, coin] of this.coins.entries()) {
      coin.spinner.rotation.y = t * 2.4 + i
      coin.group.position.y = coin.home.y + Math.sin(t * 2 + i) * 0.08
      if (coin.takenAt !== null) {
        const since = t - coin.takenAt
        coin.group.visible = since > COIN_RESPAWN
        if (since > COIN_RESPAWN) {
          // Back with a pop that overshoots.
          const grow = Math.min((since - COIN_RESPAWN) * 4, 1)
          coin.spinner.scale.setScalar(grow * (1 + Math.sin(grow * Math.PI) * 0.4))
          if (grow >= 1) coin.takenAt = null
        }
      } else {
        coin.spinner.scale.setScalar(1)
      }
      // The robot collects coins it walks through.
      if (
        coin.takenAt === null &&
        Math.hypot(coin.home.x - this.robot.position.x, coin.home.z - this.robot.position.z) <
          0.45 &&
        Math.abs(coin.home.y - (this.robot.position.y + 0.6)) < 0.8
      ) {
        this.collect(i)
      }
    }
  }

  private updateScenery(dt: number, t: number) {
    for (const tree of this.trees) {
      step(tree.shake, 0, 10, 0.2, dt)
      tree.inner.rotation.z = tree.shake.x * 0.04
      tree.inner.rotation.x = tree.shake.x * 0.02
    }
    step(this.crate.spring, 0, 14, 0.25, dt)
    this.crate.inner.position.y = Math.max(-0.1, -this.crate.spring.x * 0.05)
    this.crate.inner.scale.set(
      1 - this.crate.spring.x * 0.03,
      1 + this.crate.spring.x * 0.05,
      1 - this.crate.spring.x * 0.03,
    )

    for (const platform of this.platforms) {
      step(platform.spring, 0, 9, 0.3, dt)
      platform.group.position.y = platform.y + Math.sin(t * 1.1 + platform.phase) * 0.12
      platform.inner.position.y = platform.spring.x * 0.06
    }
    for (const islet of this.islets) {
      step(islet.spring, 0, 5, 0.3, dt)
      step(islet.spin, 0, 2, 0.6, dt)
      islet.group.position.y =
        islet.y + Math.sin(t * 0.8 + islet.phase) * 0.18 + islet.spring.x * 0.1
      islet.inner.rotation.y += islet.spin.x * dt * 0.2
    }
    for (const gem of this.gems) {
      step(gem.spin, 0, 3, 0.9, dt)
      gem.group.rotation.y += (0.4 + gem.spin.x) * dt
    }

    step(this.fence.wobble, 0, 12, 0.2, dt)
    this.fence.inner.rotation.x = this.fence.wobble.x * 0.01
    step(this.underside.shake, 0, 18, 0.2, dt)
    this.underside.inner.position.x = this.underside.shake.x * 0.02

    for (const plank of this.planks) {
      const u = plank.userData.u as number
      const age = t - this.bridgeWaveAt - u * 0.5
      const wave = age > 0 && age < 1 ? Math.sin(age * 12) * 0.12 * (1 - age) : 0
      plank.position.y = (plank.userData.y as number) + Math.sin(t * 1.3 + u * 4) * 0.015 + wave
    }

    step(this.flag.raise, 0, 3, 0.4, dt)
    const raised = Math.max(0, Math.min(1, 1 - (t - this.flag.raisedAt) / 3))
    this.flag.cloth.position.y = 1.55 + raised * 0.45 - Math.abs(this.flag.raise.x) * 0.02

    // The lantern flickers, and fades in or out when switched.
    const switched = Math.min((t - this.lamp.toggledAt) * 3, 1)
    const level = this.lamp.on ? switched : 1 - switched
    const flicker = 0.85 + Math.sin(t * 13) * 0.05 + Math.sin(t * 31) * 0.05
    this.lamp.bulb.emissiveIntensity = level * flicker * 1.2

    // The fish leaps in an arc and dives back.
    const leap = t - this.fish.jumpAt
    if (t > this.fish.nextAt) {
      this.fish.jumpAt = t
      this.fish.nextAt = t + 7 + this.random() * 5
    }
    this.fish.mesh.visible = leap < 0.9
    if (this.fish.mesh.visible) {
      const u = leap / 0.9
      this.fish.mesh.position.set(2.5 + u * 1.0, -0.1 + Math.sin(u * Math.PI) * 0.9, -2.3 + u * 0.6)
      this.fish.mesh.rotation.set(0, -0.5, Math.cos(u * Math.PI) * 1.1)
      if (leap + dt >= 0.9) {
        this.droplets.emit({
          position: this.fish.mesh.position.clone(),
          velocity: new Vector3(0, 2.5, 0),
          life: 0.4,
          gravity: 12,
        })
      }
    }

    // Lily pads turn slowly on the water.
    for (const pad of this.pads) {
      pad.rotation.y = Math.sin(t * 0.3 + (pad.userData.drift as number)) * 0.6
    }

    // Fireflies wander and twinkle.
    for (const [i, seed] of this.fireflySeeds.entries()) {
      const x = seed.x + Math.sin(t * 0.4 + i) * 0.5
      const y = seed.y + Math.sin(t * 0.9 + i * 2) * 0.2
      const z = seed.z + Math.cos(t * 0.35 + i * 1.3) * 0.5
      const glow = Math.max(0, Math.sin(t * 2 + i * 1.7))
      this.matrix.makeScale(glow, glow, glow).setPosition(x, y, z)
      this.fireflies.setMatrixAt(i, this.matrix)
    }
    this.fireflies.instanceMatrix.needsUpdate = true
  }

  private updateSky(dt: number, t: number) {
    for (const cloud of this.clouds) {
      step(cloud.squash, 0, 8, 0.3, dt)
      const boost = t < cloud.boostUntil ? 4 : 1
      cloud.group.position.x += cloud.speed * boost * dt
      if (cloud.group.position.x > CLOUD_RANGE) cloud.group.position.x = -CLOUD_RANGE
      // Clouds shrink away at the ends of their drift, so they never cross the frame edge.
      const edge = Math.min(1, (CLOUD_RANGE - Math.abs(cloud.group.position.x)) / 1.5)
      cloud.inner.scale
        .set(1 - cloud.squash.x * 0.06, 1 + cloud.squash.x * 0.08, 1)
        .multiplyScalar(cloud.scale * Math.max(edge, 0.001))
    }
    for (const bird of this.birds) {
      const fast = t < bird.boostUntil
      bird.angle += dt * (fast ? 1.1 : 0.32)
      const climb = fast ? Math.sin(((bird.boostUntil - t) * Math.PI) / 2.2) * 1.4 : 0
      bird.group.position.set(
        Math.cos(bird.angle) * bird.radius,
        bird.height + Math.sin(t * 1.3 + bird.radius) * 0.2 + climb,
        Math.sin(bird.angle) * bird.radius,
      )
      bird.group.rotation.set(0, -bird.angle, fast ? 0.4 : 0.2)
      const flap = Math.sin(t * (fast ? 26 : 11) + bird.radius) * 0.75
      bird.wings[0]?.rotation.set(0, 0, flap)
      bird.wings[1]?.rotation.set(0, 0, -flap)
    }
    const fast = t < this.butterfly.boostUntil
    const k = fast ? 2.5 : 1
    this.butterfly.group.position.set(
      -1.8 + Math.sin(t * 0.7 * k) * 1.1,
      0.7 + Math.sin(t * 2.3 * k) * 0.18 + (fast ? 0.6 : 0),
      0.6 + Math.sin(t * 0.45 * k + 1) * 1.2,
    )
    this.butterfly.group.rotation.y = Math.cos(t * 0.7 * k) * 1.2
    const beat = Math.sin(t * (fast ? 40 : 22)) * 1.1
    this.butterfly.wings[0]?.rotation.set(0, beat, 0)
    this.butterfly.wings[1]?.rotation.set(0, -beat, 0)
  }

  /** The runaway counter, plus whatever was collected, redrawn only when its text changes. */
  private updateCounter(dt: number, t: number) {
    step(this.sign.shake, 0, 16, 0.2, dt)
    step(this.counterBump, 0, 14, 0.3, dt)
    this.sign.inner.rotation.z = this.sign.shake.x * 0.01
    const pop = 1 + this.counterBump.x * 0.015
    this.sign.inner.scale.setScalar(pop)

    const cycle = (t % CHEAT_CYCLE) / CHEAT_CYCLE
    let value = Math.floor(cycle ** 3 * 999_000) + this.collected * 100
    const age = t - this.beatAt
    // The story pins the counter: nothing while losing, everything once cheating.
    if (this.beat === BEAT.years) value = 0
    if (this.beat === BEAT.flash) value = Math.min(Math.floor(Math.max(age - 1.6, 0) * 40), 120)
    if (this.beat === BEAT.losing) value = 120
    if (this.beat === BEAT.cheats && age > 0.4) value = 999_999
    const glitch = t < this.sign.glitchUntil || (this.beat === BEAT.memory && Math.sin(t * 9) > 0.6)
    if (glitch) value = Math.floor(this.random() * 999_999)
    const text = `COINS ${String(Math.min(value, 999_999)).padStart(6, '0')}`
    if (text === this.sign.text) return
    this.sign.text = text
    const { context: ctx, texture } = this.sign
    const { width, height } = ctx.canvas
    ctx.fillStyle = PALETTE.navy
    ctx.fillRect(0, 0, width, height)
    ctx.font = `700 ${height * 0.36}px "Bricolage Grotesque", system-ui, sans-serif`
    ctx.textBaseline = 'middle'
    ctx.fillStyle = glitch ? PALETTE.paper : PALETTE.soft
    ctx.textAlign = 'left'
    ctx.fillText('COINS', width * 0.06, height * 0.54)
    ctx.textAlign = 'right'
    ctx.fillStyle = glitch ? PALETTE.cobalt : PALETTE.paper
    ctx.fillText(text.slice(6), width * 0.94, height * 0.54)
    texture.needsUpdate = true
  }

  private updateDrops(dt: number, t: number) {
    for (const drop of [...this.drops]) {
      drop.coin.rotation.y += dt * 8
      if (drop.landedAt === null) {
        drop.velocity.y -= 18 * dt
        drop.coin.position.addScaledVector(drop.velocity, dt)
        if (drop.coin.position.y < 0.3) {
          drop.coin.position.y = 0.3
          if (drop.bounced) {
            drop.landedAt = t
          } else {
            drop.bounced = true
            drop.velocity.y = 4
            this.puff(drop.coin.position, 0.3, 4)
            this.rippleTiles(drop.coin.position.x, drop.coin.position.z)
          }
        }
      } else if (t - drop.landedAt > 1.2) {
        this.sparkle(drop.coin.position, 6)
        this.bump(1)
        this.world.remove(drop.coin)
        this.drops.splice(this.drops.indexOf(drop), 1)
      }
    }
  }
}
