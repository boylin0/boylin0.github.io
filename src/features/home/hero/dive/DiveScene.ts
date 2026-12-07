import {
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Timer,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { PALETTE } from '@/lib/scene/materials'
import { Particles } from '@/lib/scene/Particles'
import { Robot } from '@/lib/scene/Robot'
import { seededRandom } from '@/lib/scene/Stage'
import { renderLimits, type WebGLCanvas } from '@/lib/scene/webgl'
import { disposeKit, MATS, SHAPES, setInstance } from './kit'
import { createLayers, GAP, type Layer, PLATE, ROBOT_SPOT } from './layers'

const MAX_DPR = 1.75
const LIMITS = renderLimits(MAX_DPR)
/** Largest time step simulated at once, so a stalled tab does not jump ahead. */
const MAX_DELTA = 1 / 30
/** Main-thread milliseconds a frame may take before the device counts as too slow. */
const FRAME_BUDGET_MS = 40
/** Consecutive frames over budget after which the scene stops animating for good. */
const SLOW_FRAME_LIMIT = 8
/** Seconds the camera takes to sink one layer. */
const LAYER_SECONDS = 4.6
/**
 * How much the descent slows over each layer and speeds up through each lid: 0 sinks at an even
 * pace, 1 comes to a stop on every layer.
 */
const LINGER = 0.82
/** Camera offset from the point it looks at, on a wide and on a narrow viewport. */
const VIEW_WIDE = new Vector3(0, 21, 24)
const VIEW_NARROW = new Vector3(0, 40, 35)
/**
 * Where the stack sits on screen, as a share of the canvas from its center. The introduction
 * covers the lower left, so the stack moves to the upper right on wide screens and to the top
 * on narrow ones.
 */
const FRAME_WIDE = { x: 0.23, y: 0.16 }
const FRAME_NARROW = { x: 0, y: 0.32 }
const PARALLAX = new Vector2(0.9, 0.5)
const ROBOT_SCALE = 0.62
const GRAVITY = 32
/** Lift of a hovered object, in world units. */
const HOVER_LIFT = 0.18
const BIT_COUNT = 70
/** Half the height of the band of bits kept around the camera. */
const BIT_SPAN = 12

const smoothstep = (a: number, b: number, x: number) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return k * k * (3 - 2 * k)
}

/**
 * A stack of lids, one per layer of a computer, that open one after another while the camera sinks
 * in one continuous shot from the browser down to the silicon. Below the silicon the stack starts
 * again with the browser, so the shot loops without a cut. The avatar robot drops through each
 * opening, follows the pointer and answers presses; each layer reacts to presses on its parts.
 */
export class DiveScene {
  /** Builds the scene and compiles its shaders without blocking the main thread where possible. */
  static async create(container: HTMLElement, gl: WebGLCanvas) {
    const scene = new DiveScene(container, gl)
    try {
      await scene.renderer.compileAsync(scene.scene, scene.camera)
    } catch (error) {
      scene.dispose()
      throw error
    }
    scene.frameStill()
    return scene
  }

  readonly layerCount: number
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(34, 1, 0.1, 90)
  private readonly layers: Layer[]
  private readonly robot: Robot
  private readonly sparks: Particles
  private readonly bits: InstancedMesh
  private readonly bitState: { x: number; y: number; z: number; speed: number; size: number }[] = []
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>
  private readonly timer = new Timer()
  private readonly raycaster = new Raycaster()
  private readonly ndc = new Vector2()
  private readonly parallax = new Vector2()
  private readonly focus = new Vector3()
  private readonly view = new Vector3()
  private readonly floor = new Plane(new Vector3(0, 1, 0), 0)
  private readonly floorHit = new Vector3()
  private readonly local = new Vector3()
  private readonly lifts = new Map<Object3D, { base: number; lift: number }>()
  private readonly cleanup: (() => void)[] = []
  private depth = 0
  /** Layers travelled, counting the share of the current one; the depth eases along it. */
  private travel = 0
  private time = 0
  private pointerInside = false
  private hovered: Object3D | null = null
  private robotHovered = false
  private robotLayer = 0
  private robotSpeed = 0
  private airborne = false
  private ringAt = Number.NEGATIVE_INFINITY
  private running = false
  private lastFrame = Number.NEGATIVE_INFINITY
  private tooSlow = false
  private slowFrames = 0

  private constructor(
    private readonly container: HTMLElement,
    gl: WebGLCanvas,
  ) {
    this.renderer = new WebGLRenderer(gl)
    this.renderer.setPixelRatio(LIMITS.pixelRatio)
    this.renderer.outputColorSpace = SRGBColorSpace
    container.append(this.renderer.domElement)

    const background = getComputedStyle(container).getPropertyValue('--bg').trim() || PALETTE.night
    this.scene.background = new Color(background)
    this.scene.fog = new Fog(background, 15, 32)
    this.scene.add(new HemisphereLight(PALETTE.soft, PALETTE.night, 1.7))
    const sun = new DirectionalLight(0xffffff, 2.1)
    sun.position.set(4, 10, 7)
    this.scene.add(sun)

    this.layers = createLayers()
    this.layerCount = this.layers.length
    for (const layer of this.layers) this.scene.add(layer.root)

    this.robot = new Robot({
      onTakeoff: (coins) => this.burst(coins),
      onLand: () => this.landed(),
      onStep: () => {},
    })
    this.robot.scale.setScalar(ROBOT_SCALE)
    this.robot.position.copy(ROBOT_SPOT)
    this.robot.facing = 0
    this.scene.add(this.robot)
    this.sparks = new Particles(this.scene, SHAPES.box, MATS.glow, 24)

    const random = seededRandom(0x0b17)
    this.bits = new InstancedMesh(SHAPES.box, MATS.glowCobalt, BIT_COUNT)
    for (let i = 0; i < BIT_COUNT; i++) {
      this.bitState.push({
        x: (random() < 0.5 ? -1 : 1) * (PLATE.width / 2 + 0.6 + random() * 3),
        y: (random() * 2 - 1) * BIT_SPAN,
        z: (random() - 0.5) * PLATE.depth * 1.4,
        speed: 0.2 + random() * 0.5,
        size: 0.05 + random() * 0.07,
      })
    }
    this.scene.add(this.bits)
    this.placeBits(0)

    const ringGeometry = new RingGeometry(0.55, 0.7, 40).rotateX(-Math.PI / 2)
    const ringMaterial = new MeshBasicMaterial({
      color: PALETTE.soft,
      transparent: true,
      side: DoubleSide,
      depthWrite: false,
    })
    this.ring = new Mesh(ringGeometry, ringMaterial)
    this.ring.visible = false
    this.scene.add(this.ring)

    this.cleanup.push(() => {
      for (const layer of this.layers) layer.dispose()
      ringGeometry.dispose()
      ringMaterial.dispose()
      this.bits.dispose()
      disposeKit()
    })
    this.resize()
    this.listen()
  }

  /** Starts or stops the render loop. A stopped scene keeps showing its last frame. */
  setRunning(running: boolean) {
    if (this.tooSlow) running = false
    if (running === this.running) return
    this.running = running
    if (running) {
      this.timer.reset()
      this.renderer.setAnimationLoop((time) => this.frame(time))
    } else {
      this.renderer.setAnimationLoop(null)
      this.frameStill()
    }
  }

  dispose() {
    this.renderer.setAnimationLoop(null)
    for (const fn of this.cleanup) fn()
    this.timer.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private listen() {
    const element = this.renderer.domElement
    const onMove = (event: PointerEvent) => {
      this.pointerInside = true
      this.setPointer(event)
    }
    const onLeave = () => {
      this.pointerInside = false
      this.hovered = null
      this.robotHovered = false
      this.parallax.set(0, 0)
      this.robot.follow(null)
      element.style.cursor = ''
    }
    const onClick = (event: MouseEvent) => {
      if (!this.running) return
      this.setPointer(event)
      this.press()
    }
    element.addEventListener('pointermove', onMove)
    element.addEventListener('pointerleave', onLeave)
    element.addEventListener('click', onClick)
    const observer = new ResizeObserver(() => {
      this.resize()
      if (!this.running) this.frameStill()
    })
    observer.observe(this.container)
    this.cleanup.push(() => {
      element.removeEventListener('pointermove', onMove)
      element.removeEventListener('pointerleave', onLeave)
      element.removeEventListener('click', onClick)
      observer.disconnect()
    })
  }

  /** How many layers down the layer in view sits; layers repeat every `layerCount`. */
  private get activeDepth() {
    return Math.round(this.depth)
  }

  private layerAt(depth: number) {
    const n = this.layerCount
    return this.layers[((depth % n) + n) % n]
  }

  private setPointer(event: MouseEvent) {
    const box = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1,
    )
    this.parallax.copy(this.ndc)
  }

  /** Finds what the pointer is over: the robot, a part of the current layer, or its floor. */
  private pick() {
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const layer = this.layerAt(this.activeDepth)
    this.floor.constant = this.activeDepth * GAP
    const floor = this.raycaster.ray.intersectPlane(this.floor, this.floorHit)
    const robotHit = this.raycaster.intersectObject(this.robot, true)[0]
    const hits = layer ? this.raycaster.intersectObjects(layer.targets, true) : []
    let part: Object3D | null = null
    const first = hits[0]
    if (first && layer && (!robotHit || first.distance < robotHit.distance)) {
      let object: Object3D | null = first.object
      while (object && !layer.targets.includes(object)) object = object.parent
      part = object
    }
    return { layer, floor, robot: !part && Boolean(robotHit), part, point: first?.point ?? floor }
  }

  private press() {
    const { layer, floor, robot, part, point } = this.pick()
    if (robot) {
      this.robot.jump()
      return
    }
    if (part && layer && point) {
      layer.press(part, layer.content.worldToLocal(this.local.copy(point)), this.time)
      this.robot.glance(point)
      return
    }
    if (floor && this.robotLayer === this.activeDepth && !this.airborne) {
      const x = Math.min(Math.max(floor.x, -PLATE.width / 2 + 0.8), PLATE.width / 2 - 0.8)
      const z = Math.min(Math.max(floor.z, -PLATE.depth / 2 + 0.8), PLATE.depth / 2 - 0.8)
      this.robot.walkTo(x, z)
    }
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.container
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.camera.aspect = width / height
    const frame = this.camera.aspect < 1 ? FRAME_NARROW : FRAME_WIDE
    this.camera.setViewOffset(width, height, -frame.x * width, frame.y * height, width, height)
    this.camera.updateProjectionMatrix()
    // Fog starts just past the layer in view, so only the layers below it fade.
    const distance = (this.camera.aspect < 1 ? VIEW_NARROW : VIEW_WIDE).length()
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.near = distance + 1
      // Narrow screens put the stack right above the introduction, so the layer below fades sooner.
      this.scene.fog.far = distance + (this.camera.aspect < 1 ? 8 : 16)
    }
  }

  private frame(time: number) {
    if (time - this.lastFrame < LIMITS.minFrameMs) return
    this.lastFrame = time
    const start = performance.now()
    this.timer.update(time)
    const dt = Math.min(this.timer.getDelta(), MAX_DELTA)
    this.travel += dt / LAYER_SECONDS
    if (this.travel >= this.layerCount) this.rebase()
    const whole = Math.floor(this.travel)
    const part = this.travel - whole
    this.depth = whole + part - (Math.sin(part * Math.PI * 2) / (Math.PI * 2)) * LINGER
    this.advance(dt)
    this.renderer.render(this.scene, this.camera)

    this.slowFrames = performance.now() - start > FRAME_BUDGET_MS ? this.slowFrames + 1 : 0
    if (this.slowFrames >= SLOW_FRAME_LIMIT) {
      this.setRunning(false)
      this.tooSlow = true
    }
  }

  /**
   * Starts the stack over from the top once the camera has passed every layer. The layers repeat,
   * so the view does not change; only the robot and its effects move up with it.
   */
  private rebase() {
    const lift = this.layerCount * GAP
    this.travel -= this.layerCount
    this.robot.position.y += lift
    this.robotLayer -= this.layerCount
    this.ring.position.y += lift
  }

  /** Renders the layer in view at once, with nothing moving on its own. */
  private frameStill() {
    this.depth = Math.round(this.depth)
    this.robotLayer = this.robotGoal()
    this.robot.position.y = -this.robotLayer * GAP
    this.airborne = false
    this.robotSpeed = 0
    this.advance(0)
    this.renderer.render(this.scene, this.camera)
  }

  /** The layer the robot belongs on: it drops as soon as the lid under it starts to open. */
  private robotGoal() {
    return Math.floor(this.depth + 0.75)
  }

  private advance(dt: number) {
    this.time += dt
    const t = this.time
    const depth = this.depth
    const active = this.activeDepth
    const n = this.layerCount

    let picked: ReturnType<DiveScene['pick']> | null = null
    if (this.pointerInside && this.running) {
      picked = this.pick()
      this.hovered = picked.part
      this.robotHovered = picked.robot
      if (picked.floor) this.robot.follow(picked.floor)
      this.renderer.domElement.style.cursor = picked.part || picked.robot ? 'pointer' : ''
    }
    this.robot.hovered = this.robotHovered

    this.layers.forEach((layer, i) => {
      // The copy of this layer that sits at or just below the camera, in a stack that repeats.
      const k = i + n * Math.ceil((depth - 0.95 - i) / n)
      layer.root.position.y = -k * GAP
      const visible = depth > k - 1.6 && depth < k + 0.6
      layer.root.visible = visible
      if (!visible) return
      layer.open(smoothstep(k + 0.05, k + 0.75, depth))
      const focus = Math.max(1 - Math.abs(depth - k), 0)
      let pointer: Vector3 | null = null
      if (k === active && picked?.floor) {
        pointer = layer.content.worldToLocal(this.local.copy(picked.floor))
      }
      layer.update({ time: t, dt, focus, pointer })
      for (const target of layer.targets)
        this.lift(target, k === active && target === this.hovered, dt)
    })

    this.moveRobot(dt)
    this.robot.update(dt)
    this.sparks.update(dt)
    this.placeBits(dt)

    const age = (t - this.ringAt) / 0.7
    this.ring.visible = age >= 0 && age < 1
    if (this.ring.visible) {
      this.ring.scale.setScalar(1 + age * 3)
      this.ring.material.opacity = 1 - age
    }

    const narrow = this.camera.aspect < 1
    this.view.copy(narrow ? VIEW_NARROW : VIEW_WIDE)
    this.focus.set(0, -depth * GAP, 0)
    this.camera.position.set(
      this.focus.x + this.view.x + this.parallax.x * PARALLAX.x,
      this.focus.y + this.view.y + this.parallax.y * PARALLAX.y,
      this.focus.z + this.view.z,
    )
    this.camera.lookAt(this.focus)
  }

  /** Raises a hovered part a little and lowers it again once the pointer leaves. */
  private lift(target: Object3D, hovered: boolean, dt: number) {
    let state = this.lifts.get(target)
    if (!state) {
      if (!hovered) return
      state = { base: target.position.y, lift: 0 }
      this.lifts.set(target, state)
    }
    state.lift += ((hovered ? 1 : 0) - state.lift) * (dt > 0 ? 1 - Math.exp(-dt * 14) : 1)
    target.position.y = state.base + state.lift * HOVER_LIFT
  }

  /** Drops the robot through each lid as it opens. */
  private moveRobot(dt: number) {
    if (dt === 0) return
    const n = this.layerCount
    const goal = this.robotGoal()
    const goalY = -goal * GAP
    const robot = this.robot.position
    if (!this.airborne && Math.abs(robot.y - goalY) > 0.01) {
      this.airborne = true
      this.robotSpeed = robot.y < goalY ? Math.sqrt(2 * GRAVITY * (goalY - robot.y + 1.2)) : 3
      this.robot.walkTo(ROBOT_SPOT.x, ROBOT_SPOT.z)
    }
    if (!this.airborne) return
    this.robotSpeed -= GRAVITY * dt
    robot.y += this.robotSpeed * dt
    robot.x += (ROBOT_SPOT.x - robot.x) * Math.min(dt * 3, 1)
    robot.z += (ROBOT_SPOT.z - robot.z) * Math.min(dt * 3, 1)
    if (this.robotSpeed < 0 && robot.y <= goalY) {
      robot.y = goalY
      this.robotSpeed = 0
      this.airborne = false
      this.robotLayer = goal
      this.landed()
      if (((goal % n) + n) % n === n - 1) this.robot.cheer()
    }
  }

  private landed() {
    this.ringAt = this.time
    this.ring.position.set(
      this.robot.position.x,
      this.robot.position.y + 0.03,
      this.robot.position.z,
    )
    this.robot.nudge(-3)
    this.burst(3)
  }

  private burst(count: number) {
    const from = this.robot.headPosition()
    for (let i = 0; i < count; i++) {
      const angle = (i / Math.max(count, 1)) * Math.PI * 2 + this.time
      this.sparks.emit({
        position: from,
        velocity: new Vector3(Math.cos(angle) * 2.2, 3.5 + (i % 2), Math.sin(angle) * 2.2),
        life: 0.9,
        gravity: 9,
        spin: 6,
        scale: 0.16,
      })
    }
  }

  /** Floats the loose bits upward past the camera, wrapping them back below it. */
  private placeBits(dt: number) {
    this.bitState.forEach((bit, i) => {
      bit.y += bit.speed * dt
      if (bit.y > BIT_SPAN) bit.y -= BIT_SPAN * 2
      const y = bit.y - this.depth * GAP
      setInstance(this.bits, i, [bit.size, bit.size, bit.size], [bit.x, y, bit.z], bit.y)
    })
  }
}
