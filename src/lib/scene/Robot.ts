import {
  BackSide,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  ShaderMaterial,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { seededRandom, step } from './Stage'

/** How high the robot floats above the ground at rest, in model units. */
const HOVER = 0.35
const GRAVITY = 26
/** Take-off speed for a jump about 2 model units high. */
const JUMP_SPEED = Math.sqrt(2 * GRAVITY * 2)
/** A second press in the air adds this share of the take-off speed, once. */
const DOUBLE_JUMP = 0.55
const HOP_SPEED = JUMP_SPEED * 0.5
/** The highest the feet ever get, in model units, so a jump stays inside the frame. */
const MAX_HEIGHT = 3.4
const CROUCH_SECONDS = 0.13
/** Holding a press longer than this charges the jump no further. */
const FULL_CHARGE = 0.8
/** The clockwise lean of the avatar, in radians. */
const LEAN = -0.23
const BREATH_SECONDS = 3.2
/** Seconds without pointer movement before the robot starts fidgeting on its own. */
const IDLE_AFTER = 2.5
const NECK_Y = 1.97
/** Walking speed in the parent's units per second. */
const WALK_SPEED = 1.9
/** Leg swing in radians per second at full stride; two steps per cycle. */
const STRIDE_RATE = 9
/** Seconds after arriving before the robot turns back to the camera. */
const SETTLE_AFTER = 1.4
/** The heading that faces the isometric camera. */
export const FACING_CAMERA = Math.PI / 4

const EDGE_COLOR = '#57536e'
/** Thickness of the dark outline around the head, in model units. */
const EDGE = 0.09

/** The avatar's shell, lit like an illustration rather than shiny like plastic. */
const SHELL = {
  top: '#fbfaff',
  bottom: '#d3cdf0',
  shade: '#8a84c2',
  rim: '#c9cdff',
  bounce: '#4655ff',
}

const SHELL_VERTEX = /* glsl */ `
varying vec3 vNormal;
varying vec3 vLocal;

void main() {
  vNormal = normalize(normalMatrix * normal);
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

/**
 * Soft cel shading: half-Lambert light in two blurred bands, a top-to-bottom tint per part as in
 * the avatar, blue light bounced up from the ground onto faces that point down, a darker band
 * at the bottom of each part, a cool rim on the silhouette and a faint matte grain.
 */
const SHELL_FRAGMENT = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uShade;
uniform vec3 uRim;
uniform vec3 uBounce;
uniform vec3 uLight;
uniform float uHalfHeight;

varying vec3 vNormal;
varying vec3 vLocal;

float hash(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

void main() {
  vec3 n = normalize(vNormal);
  float light = dot(n, uLight) * 0.5 + 0.5;
  float bands = smoothstep(0.32, 0.42, light) * 0.6 + smoothstep(0.68, 0.78, light) * 0.4;

  float height = vLocal.y / uHalfHeight;
  vec3 base = mix(uBottom, uTop, smoothstep(-1.0, 1.0, height));
  vec3 color = mix(uShade, base, 0.45 + bands * 0.55);

  color = mix(color, uBounce, smoothstep(0.1, -0.9, n.y) * 0.22);
  color *= 1.0 - smoothstep(-0.7, -1.0, height) * 0.1;

  float rim = pow(1.0 - max(n.z, 0.0), 3.0);
  color = mix(color, uRim, rim * 0.5);

  color *= 0.985 + hash(floor(vLocal * 90.0)) * 0.03;

  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`

type Fidget = 'look' | 'wave' | 'hop' | 'wiggle'
const FIDGETS: Fidget[] = ['look', 'wave', 'hop', 'wiggle']

const restSprings = () => ({
  gaze: { x: 0, v: 0 },
  pitch: { x: 0, v: 0 },
  roll: { x: 0, v: 0 },
  turn: { x: 0, v: 0 },
  spin: { x: 0, v: 0 },
  squash: { x: 1, v: 0 },
  bob: { x: 0, v: 0 },
  splay: { x: 0, v: 0 },
  armLeft: { x: 0, v: 0 },
  armRight: { x: 0, v: 0 },
  heading: { x: FACING_CAMERA, v: 0 },
  stride: { x: 0, v: 0 },
})

/** The smallest signed angle from `from` to `to`. */
function angleTo(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export type RobotEvents = {
  /** The robot left the ground and throws `coins` from its head. */
  onTakeoff: (coins: number) => void
  /** The robot touched down; `strength` is 1 for a normal jump. */
  onLand: (strength: number) => void
  /** A foot came down while walking. */
  onStep: () => void
}

/**
 * The robot from the boylin0 avatar, built from rounded boxes and animated with springs. It
 * breathes, bobs, walks to a point with swinging limbs, turns its head toward what it is shown,
 * fidgets while nobody moves the pointer, and jumps with a crouch, stretch, spin and squash.
 * Its position and heading are in the parent's space; everything below is in model units.
 */
export class Robot extends Group {
  /** The pointer is over the robot, so it perks up. */
  hovered = false
  /** The heading it turns to when standing still, in radians; null faces the camera. */
  facing: number | null = null
  /** Hangs its head and arms. */
  sad = false
  /** Taps at a keyboard in front of it. */
  typing = false

  private readonly body = new Group()
  private readonly squashGroup = new Group()
  private readonly torso: Mesh
  private readonly head = new Group()
  private readonly arms: Group[] = []
  private readonly legs: Group[] = []
  private springs = restSprings()
  private held: Object3D | null = null
  private typeAmount = 0
  private random = seededRandom(7)
  private time = 0

  private charging = false
  private chargeAt = 0
  private chargeHeld = 0
  private crouchFor = CROUCH_SECONDS
  private phase: 'ground' | 'crouch' | 'air' = 'ground'
  private phaseAt = 0
  private height = 0
  private speed = 0
  private pendingSpeed = 0
  private pendingCoins = 0
  private doubled = false
  private spinTarget = 0

  private goal: { x: number; z: number } | null = null
  private arrivedAt = Number.NEGATIVE_INFINITY
  private stridePhase = 0
  private pointer: Vector3 | null = null
  private pointerAt = Number.NEGATIVE_INFINITY
  private look: { point: Vector3; until: number } | null = null
  private fidget: Fidget | null = null
  private fidgetAt = 0
  private nextFidgetAt = 3
  private lastFidget: Fidget | null = null

  constructor(private readonly events: RobotEvents) {
    super()
    this.torso = this.build()
    this.rest()
  }

  /** Holds an object in the right hand, or empties the hand with null. */
  hold(object: Object3D | null) {
    const shoulder = this.arms[1]
    if (!shoulder) return
    if (this.held) shoulder.remove(this.held)
    this.held = object
    if (object) {
      object.position.set(0, -0.62, 0.12)
      shoulder.add(object)
    }
  }

  /** Puts an object on the head, placed in the head's own space. */
  wear(object: Object3D) {
    this.head.add(object)
  }

  /** Where the head is in world space, for effects that start from it. */
  headPosition(target = new Vector3()) {
    return this.head.localToWorld(target.set(0, 1.6, 0))
  }

  get airborne() {
    return this.phase !== 'ground'
  }

  /** Follows a point in the parent's space with the head, or looks ahead when it is null. */
  follow(point: Vector3 | null) {
    if (point && this.pointer?.equals(point)) return
    this.pointer = point?.clone() ?? null
    this.pointerAt = this.time
    if (this.fidget === 'look') this.fidget = null
  }

  /** Turns toward a point in the parent's space for a moment. */
  glance(point: Vector3) {
    this.look = { point: point.clone(), until: this.time + 1.6 }
    this.pointerAt = this.time
    if (this.fidget === 'look') this.fidget = null
  }

  /** Walks to a point on the ground, in the parent's space. */
  walkTo(x: number, z: number) {
    this.goal = { x, z }
    this.pointerAt = this.time
    if (this.fidget !== 'wave') this.fidget = null
  }

  /** A press is held on the robot: it crouches and charges its next jump. */
  setCharging(charging: boolean) {
    if (charging === this.charging) return
    if (charging) this.chargeAt = this.time
    else this.chargeHeld = this.time - this.chargeAt
    this.charging = charging
  }

  /** Jumps from the ground, higher the longer the press was held, or jumps again in the air. */
  jump() {
    if (this.phase === 'ground') {
      const held = this.charging ? this.time - this.chargeAt : this.chargeHeld
      this.chargeHeld = 0
      const charge = Math.min(held / FULL_CHARGE, 1)
      // A charged robot is already crouched, so it leaves almost at once.
      this.crouch(JUMP_SPEED * (0.9 + charge * 0.25), 7, held > 0.1 ? 0.04 : CROUCH_SECONDS)
    } else if (this.phase === 'air' && !this.doubled) {
      this.doubled = true
      const room = Math.sqrt(2 * GRAVITY * Math.max(MAX_HEIGHT - this.height, 0))
      this.speed = Math.min(Math.max(this.speed, 0) + JUMP_SPEED * DOUBLE_JUMP, room)
      this.spinTarget += Math.PI * 2
      this.springs.squash.v += 2.5
      this.events.onTakeoff(4)
    }
  }

  /** A small jump without coins. */
  hop() {
    if (this.phase === 'ground') this.crouch(HOP_SPEED, 0)
  }

  /** Waves for a moment, as if pleased. */
  cheer() {
    this.fidget = 'wave'
    this.fidgetAt = this.time
  }

  /** Shakes its head, as if startled. */
  startle() {
    this.fidget = 'wiggle'
    this.fidgetAt = this.time
  }

  /** A nudge from outside, such as the page scrolling. */
  nudge(kick: number) {
    this.springs.bob.v += kick
    this.springs.armLeft.v -= kick * 2
    this.springs.armRight.v -= kick * 2
  }

  /** Puts every spring and effect back to the first frame. */
  rest() {
    this.springs = restSprings()
    this.random = seededRandom(7)
    this.time = 0
    this.phase = 'ground'
    this.height = 0
    this.speed = 0
    this.spinTarget = 0
    this.goal = null
    this.stridePhase = 0
    this.pointer = null
    this.look = null
    this.fidget = null
    this.lastFidget = null
    this.nextFidgetAt = 3
    this.charging = false
    this.chargeHeld = 0
    this.update(0)
  }

  update(dt: number) {
    this.time += dt
    const t = this.time
    const s = this.springs

    this.walk(dt, t)

    if (this.charging) this.pointerAt = t
    this.scheduleFidget(t - this.pointerAt > IDLE_AFTER)
    const fidgetT = t - this.fidgetAt

    // The gaze follows the pointer, or a point it was shown, until the pointer rests.
    let gaze = 0
    let pitch = 0
    if (this.look && t > this.look.until) this.look = null
    const focus = this.look?.point ?? (this.goal ? null : this.pointer)
    if (focus) [gaze, pitch] = this.aim(focus)
    let roll = 0
    if (this.sad && !this.look) pitch = 0.38
    if (this.fidget === 'look') {
      // Look one way, then the other, then back to the front.
      gaze = fidgetT < 1 ? -0.7 : fidgetT < 2.1 ? 0.6 : 0
      pitch = fidgetT < 2.1 ? -0.12 : 0
      if (fidgetT > 2.6) this.fidget = null
    } else if (this.fidget === 'wiggle') {
      roll = Math.sin(fidgetT * 14) * 0.22 * Math.max(0, 1 - fidgetT / 1.1)
      if (fidgetT > 1.2) this.fidget = null
    } else if (this.fidget === 'wave' && fidgetT > 1.8) {
      this.fidget = null
    }

    // Jump: a crouch, a ballistic arc, then a landing that squashes and wobbles.
    let squashTarget = this.hovered ? 1.04 : 1
    const charge = this.charging ? Math.min((t - this.chargeAt) / FULL_CHARGE, 1) : 0
    const chargingOnGround = this.charging && this.phase === 'ground'
    if (chargingOnGround) squashTarget = 0.84 - charge * 0.1
    if (this.phase === 'crouch') {
      squashTarget = 0.8
      if (t - this.phaseAt > this.crouchFor) {
        this.phase = 'air'
        this.speed = this.pendingSpeed
        this.doubled = false
        if (this.pendingCoins) {
          this.spinTarget += Math.PI * 2
          this.events.onTakeoff(this.pendingCoins)
        }
        s.squash.v += 3
      }
    } else if (this.phase === 'air') {
      this.speed -= GRAVITY * dt
      this.height += this.speed * dt
      squashTarget = 1 + Math.max(-0.08, Math.min(0.07, this.speed * 0.008))
      if (this.height <= 0) {
        const impact = Math.min(-this.speed, JUMP_SPEED * 1.3)
        this.height = 0
        this.speed = 0
        this.phase = 'ground'
        s.squash.v -= impact * 0.35
        s.splay.v += impact * 0.5
        this.events.onLand(impact / JUMP_SPEED)
      }
    }
    step(s.squash, squashTarget, 14, 0.32, dt)

    // The body turns a third of the way toward the gaze; the head leads and finishes the turn.
    const sway = Math.sin(t * 0.5) * 0.22 * (1 - s.stride.x)
    step(s.turn, gaze * 0.35 + sway, 3.5, 1, dt)
    step(s.gaze, gaze, 9, 0.75, dt)
    step(s.pitch, pitch, 8, 0.7, dt)
    step(s.roll, roll - s.turn.v * 0.05 - s.heading.v * 0.04, 10, 0.5, dt)
    step(s.spin, this.spinTarget, 7, 0.85, dt)
    if (this.phase === 'ground' && Math.abs(this.spinTarget - s.spin.x) < 0.01) {
      this.spinTarget %= Math.PI * 2
      s.spin.x %= Math.PI * 2
    }

    // Breathing and bobbing; the legs and arms trail the bob, or swing while walking.
    const breathPhase = (t / BREATH_SECONDS) * Math.PI * 2
    const breath = Math.sin(breathPhase)
    const stride = s.stride.x
    const swing = Math.sin(this.stridePhase) * stride
    const bob = Math.sin(t * 1.9) * 0.08 * (1 - stride) + Math.abs(swing) * 0.12
    const bobSpeed = Math.cos(t * 1.9) * 0.15 * (1 - stride)
    step(s.bob, 0, 6, 0.4, dt)
    const airborne = this.phase === 'air'
    step(s.splay, airborne ? 0.22 : bobSpeed * 0.4, 9, 0.45, dt)

    let armTarget = 0.12 + breath * 0.03 - bobSpeed * 0.3
    if (this.hovered) armTarget += 0.35
    if (this.phase === 'crouch' || chargingOnGround) armTarget = -0.15 - charge * 0.2
    if (airborne) armTarget = this.speed > 0 ? 1.4 : 0.7
    if (this.sad && !airborne) armTarget = -0.08
    const waveTarget =
      this.fidget === 'wave' && fidgetT < 1.5
        ? 2.5 + Math.sin(fidgetT * 16) * 0.3
        : this.held && !airborne
          ? 0.45
          : armTarget
    step(s.armLeft, armTarget, 11, 0.45, dt)
    step(s.armRight, waveTarget, 11, 0.45, dt)

    this.rotation.y = s.heading.x
    this.body.position.y = HOVER + bob + s.bob.x + this.height
    // A fully charged robot trembles with the effort.
    this.body.position.x = chargingOnGround ? Math.sin(t * 70) * 0.025 * charge : 0
    // Leaning into the walk, and the avatar's own lean.
    const lean = LEAN * (1 - stride * 0.6) + Math.sin(t * 1.2) * 0.04
    this.body.rotation.set(stride * 0.12, s.turn.x + s.spin.x, lean, 'YXZ')
    const squash = s.squash.x
    const wide = 1 / Math.sqrt(Math.max(squash, 0.3))
    this.squashGroup.scale.set(wide, squash, wide)
    this.torso.scale.set(1 - breath * 0.008, 1 + breath * 0.018, 1 - breath * 0.008)
    // The head rides the breath a moment after the chest.
    this.head.position.y = NECK_Y + EDGE + 0.02 + Math.sin(breathPhase - 0.6) * 0.025
    this.head.rotation.set(s.pitch.x, s.gaze.x - s.turn.x, s.roll.x)
    // Typing reaches both arms forward and taps them in turn.
    const typing = this.typing && this.phase === 'ground' && stride < 0.2 ? 1 : 0
    this.typeAmount += (typing - this.typeAmount) * Math.min(dt * 8, 1)
    const reach = this.typeAmount * 1.05
    const tap = this.typeAmount * 0.16
    this.arms[0]?.rotation.set(-swing * 0.7 - reach - Math.sin(t * 23) * tap, 0, -s.armLeft.x)
    this.arms[1]?.rotation.set(swing * 0.7 - reach - Math.cos(t * 19) * tap, 0, s.armRight.x)
    if (typing) this.head.rotation.x += Math.sin(t * 11) * 0.03
    this.legs[0]?.rotation.set(swing * 0.6, 0, -s.splay.x)
    this.legs[1]?.rotation.set(-swing * 0.6, 0, s.splay.x)
  }

  private walk(dt: number, t: number) {
    const s = this.springs
    let heading = Math.abs(s.heading.x - FACING_CAMERA) < 1e-3 ? FACING_CAMERA : s.heading.x
    let moving = false
    if (this.goal) {
      const dx = this.goal.x - this.position.x
      const dz = this.goal.z - this.position.z
      const distance = Math.hypot(dx, dz)
      if (distance < 0.04) {
        this.goal = null
        this.arrivedAt = t
      } else {
        heading = Math.atan2(dx, dz)
        // Turn first, then walk, so it never slides sideways.
        if (Math.abs(angleTo(s.heading.x, heading)) < 0.7) {
          const travel = Math.min(distance, WALK_SPEED * dt)
          this.position.x += (dx / distance) * travel
          this.position.z += (dz / distance) * travel
          moving = true
        }
      }
    } else if (t - this.arrivedAt > SETTLE_AFTER) {
      heading = this.facing ?? FACING_CAMERA
    }
    step(s.heading, s.heading.x + angleTo(s.heading.x, heading), 7, 0.8, dt)
    step(s.stride, moving ? 1 : 0, 10, 1, dt)

    const before = Math.sin(this.stridePhase)
    this.stridePhase += dt * STRIDE_RATE * s.stride.x
    if (moving && Math.sign(Math.sin(this.stridePhase)) !== Math.sign(before)) this.events.onStep()
    if (!moving && s.stride.x < 0.02) this.stridePhase = 0
  }

  /** Head yaw and pitch toward a point in the parent's space. */
  private aim(point: Vector3): [number, number] {
    const dx = point.x - this.position.x
    const dz = point.z - this.position.z
    const yaw = angleTo(this.springs.heading.x, Math.atan2(dx, dz))
    const headY = this.position.y + 1.4
    const pitch = Math.atan2(headY - point.y, Math.hypot(dx, dz) + 0.5) * 0.6
    return [Math.max(-0.9, Math.min(0.9, yaw)), Math.max(-0.4, Math.min(0.4, pitch))]
  }

  private crouch(speed: number, coins: number, crouchFor = CROUCH_SECONDS) {
    this.phase = 'crouch'
    this.phaseAt = this.time
    this.crouchFor = crouchFor
    this.pendingSpeed = speed
    this.pendingCoins = coins
  }

  private scheduleFidget(idle: boolean) {
    if (this.fidget || this.goal || this.phase !== 'ground' || !idle) return
    if (this.time < this.nextFidgetAt) return
    const choices = FIDGETS.filter((f) => f !== this.lastFidget)
    const fidget = choices[Math.floor(this.random() * choices.length)] ?? 'look'
    this.lastFidget = fidget
    this.fidgetAt = this.time
    // Fidgets come every one or two breaths, never on a fixed beat.
    this.nextFidgetAt = this.time + BREATH_SECONDS * (1.2 + this.random() * 0.8)
    if (fidget === 'hop') this.crouch(HOP_SPEED, 0)
    else this.fidget = fidget
  }

  private build() {
    const shell = (halfHeight: number) =>
      new ShaderMaterial({
        vertexShader: SHELL_VERTEX,
        fragmentShader: SHELL_FRAGMENT,
        uniforms: {
          uTop: { value: new Color(SHELL.top) },
          uBottom: { value: new Color(SHELL.bottom) },
          uShade: { value: new Color(SHELL.shade) },
          uRim: { value: new Color(SHELL.rim) },
          uBounce: { value: new Color(SHELL.bounce) },
          // Light from the upper left, toward the viewer, in view space.
          uLight: { value: new Vector3(-0.45, 0.75, 0.5).normalize() },
          uHalfHeight: { value: halfHeight },
        },
      })
    const edge = new MeshBasicMaterial({ color: EDGE_COLOR })
    const outline = new MeshBasicMaterial({ color: EDGE_COLOR, side: BackSide })
    const box = (w: number, h: number, d: number, r: number) =>
      new RoundedBoxGeometry(w, h, d, 5, r)
    const part = (mesh: Mesh) => {
      mesh.castShadow = true
      return mesh
    }

    const legMaterial = shell(0.25)
    const legGeometry = box(0.34, 0.5, 0.34, 0.15)
    for (const x of [-0.31, 0.31]) {
      // Legs hang from the hips so they can dangle, splay and swing.
      const hip = new Group()
      hip.position.set(x, 0.5, 0)
      const leg = part(new Mesh(legGeometry, legMaterial))
      leg.position.y = -0.25
      hip.add(leg)
      this.legs.push(hip)
      this.squashGroup.add(hip)
    }

    const torso = part(new Mesh(box(1.46, 1.54, 1.2, 0.26), shell(0.77)))
    torso.position.y = 1.2
    this.squashGroup.add(torso)

    const armGeometry = new CapsuleGeometry(0.17, 0.3, 6, 16)
    const armMaterial = shell(0.32)
    for (const side of [-1, 1]) {
      const shoulder = new Group()
      shoulder.position.set(side * 1.0, 1.85, 0)
      const arm = part(new Mesh(armGeometry, armMaterial))
      arm.position.y = -0.25
      shoulder.add(arm)
      this.arms.push(shoulder)
      this.squashGroup.add(shoulder)
    }

    // A dark neck fills the gap that a nodding head would otherwise open.
    const neck = new Mesh(new CylinderGeometry(0.34, 0.4, 0.24, 24), edge)
    neck.position.y = 2.0
    this.squashGroup.add(neck)

    const [headW, headH, headD] = [2, 1.46, 1.4]
    const headGeometry = box(headW, headH, headD, 0.34)
    const skull = part(new Mesh(headGeometry, shell(headH / 2)))
    skull.position.y = headH / 2
    const rim = new Mesh(headGeometry, outline)
    rim.position.y = headH / 2
    rim.scale.set(1 + (2 * EDGE) / headW, 1 + (2 * EDGE) / headH, 1 + (2 * EDGE) / headD)
    this.head.add(skull, rim)
    this.squashGroup.add(this.head)

    this.body.add(this.squashGroup)
    this.add(this.body)
    return torso
  }
}
