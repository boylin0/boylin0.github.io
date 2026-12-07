import {
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Mesh,
  type Object3D,
  OrthographicCamera,
  PCFShadowMap,
  Raycaster,
  Scene,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { type Clock, PALETTE } from './materials'
import { isConstrainedDevice, renderLimits, type WebGLCanvas } from './webgl'

const MAX_DPR = 1.75
const LIMITS = renderLimits(MAX_DPR)
/** Shadow map resolution; phones and low-core machines get a quarter of the texels. */
const SHADOW_MAP_SIZE = isConstrainedDevice() ? 512 : 1024
/** Longest step the simulation takes in one frame, so a stalled tab does not jump ahead. */
const MAX_STEP = 1 / 30
/** Elevation of a true isometric view: the camera looks down the diagonal of a cube. */
const ISO_ELEVATION = Math.atan(1 / Math.SQRT2)
const ISO_AZIMUTH = Math.PI / 4
const CAMERA_DISTANCE = 60
/** How far the camera orbits toward the pointer, in radians. */
const ORBIT_YAW = 0.2
const ORBIT_PITCH = 0.12
/** Zoom while a press is held, so the scene leans in toward the finger. */
const HELD_ZOOM = 1.03
const HOVER_SCALE = 1.08

export type Hit = { name: string; object: Object3D; point: Vector3 }

/** A close view the story asks for: a point in the world group and the height of view around it. */
export type Shot = { focus: Vector3; span: number }

export type StageView = {
  /** Half the width of the area that receives shadows. */
  shadow: number
}

/** Space kept clear around the framed scene, as a share of its size. */
const FRAME_MARGIN = 0.035
/** The furthest the camera sways, so the framing holds at every angle it reaches. */
const SWAY_YAW = ORBIT_YAW + 0.07
const SWAY_PITCH = ORBIT_PITCH + 0.03

export type Spring = { x: number; v: number }

/** Advances a spring by `dt`; a damping ratio below 1 overshoots before it settles. */
export function step(
  spring: Spring,
  target: number,
  frequency: number,
  damping: number,
  dt: number,
) {
  const accel = frequency * frequency * (target - spring.x) - 2 * damping * frequency * spring.v
  spring.v += accel * dt
  spring.x += spring.v * dt
}

/** Deterministic random numbers, so every visit sees the same varied scene. */
export function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A miniature seen from an isometric orthographic camera, with one soft shadow-casting sun.
 * The camera orbits a little toward the pointer and sways on its own. Objects registered as
 * interactive grow while hovered and are reported by name when pressed.
 */
export abstract class Stage {
  /** Compiles the shaders without blocking where the browser supports it, then draws once. */
  static async boot<T extends Stage>(stage: T): Promise<T> {
    try {
      await stage.renderer.compileAsync(stage.scene, stage.camera)
    } catch (error) {
      stage.dispose()
      throw error
    }
    stage.compiled = true
    stage.frameScene()
    stage.resize()
    return stage
  }

  protected readonly renderer: WebGLRenderer
  protected readonly scene = new Scene()
  protected readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 200)
  /** Simulation time in seconds, shared with every shader that moves. */
  protected readonly clock: Clock = { value: 0 }
  protected readonly target = new Vector3()
  protected readonly random = seededRandom(11)
  /** True while a press is held anywhere on the scene. */
  protected held = false
  /** Holds the whole miniature, which floats and answers scrolling; build everything in it. */
  protected readonly world = new Group()
  /** The registered object under the pointer. */
  protected hovered: Object3D | null = null

  private readonly sun: DirectionalLight
  private readonly interactive: Object3D[] = []
  private readonly raycaster = new Raycaster()
  private readonly observer: ResizeObserver
  private readonly orbit = { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, zoom: { x: 1, v: 0 } }
  private readonly float = { x: 0, v: 0 }
  private extent = { left: -1, right: 1, bottom: -1, top: 1 }
  /** The fitted view: its center offset and size, the part inside the box, and the overhang. */
  private frustum = { cx: 0, cy: 0, w: 2, h: 2, boxH: 2, bleed: 0 }
  private shot: Shot | null = null
  /** The shot the camera is on its way to; `mix` blends from the fitted view into it. */
  private readonly lens = { focus: new Vector3(), span: 1, mix: { x: 0, v: 0 } }
  private readonly aim = new Vector3()
  private readonly focusWorld = new Vector3()
  private masked = -1
  private readonly cleanup: (() => void)[] = []
  private scrollY = window.scrollY
  private running = false
  private compiled = false
  private cued = -1
  private played = -1
  private frame = 0
  private last = 0

  protected constructor(
    private readonly container: HTMLElement,
    gl: WebGLCanvas,
    private readonly readTilt: () => [number, number],
    view: StageView,
  ) {
    this.renderer = new WebGLRenderer({ ...gl, alpha: true, antialias: true })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    container.append(this.renderer.domElement)

    this.scene.add(new HemisphereLight(PALETTE.ink, PALETTE.edge, 1.9))
    this.sun = new DirectionalLight(PALETTE.paper, 2.3)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.03
    const shadow = this.sun.shadow.camera
    shadow.left = -view.shadow
    shadow.right = view.shadow
    shadow.top = view.shadow
    shadow.bottom = -view.shadow
    shadow.near = 1
    shadow.far = 60
    this.scene.add(this.sun, this.sun.target, this.world)

    const onScroll = () => {
      const delta = window.scrollY - this.scrollY
      this.scrollY = window.scrollY
      if (!this.running) return
      const kick = Math.max(-4, Math.min(4, -delta * 0.08))
      this.float.v += kick * 0.3
      this.onNudge(kick)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    this.cleanup.push(() => window.removeEventListener('scroll', onScroll))

    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(container)
    if (container.parentElement) this.observer.observe(container.parentElement)
  }

  /** Advances the scene by `dt` seconds; `t` is the simulation time. */
  protected abstract tick(dt: number, t: number): void

  /** Answers a press; `hit` is null when it landed on empty space. */
  protected abstract onPress(hit: Hit | null, clientX: number, clientY: number): void

  /** Answers a keyboard press, which has no position. */
  abstract pressDefault(): void

  /**
   * Plays beat `index` of the story told beside the scene, counted from 0. A stopped scene
   * plays the latest beat once it starts.
   */
  cue(index: number) {
    this.cued = index
    this.playCue()
  }

  private playCue() {
    if (!this.running || this.cued === this.played) return
    this.played = this.cued
    this.onCue(this.cued)
  }

  /** Moves the scene to beat `index` of the story. */
  protected onCue(_index: number) {}

  /** Answers the start of a held press. */
  protected onHoldStart(_hit: Hit | null) {}

  /** Answers the end of a held press. */
  protected onHoldEnd() {}

  /** Follows the pointer; null when it left the scene. */
  protected onPointer(_clientX: number | null, _clientY: number | null) {}

  /** Answers the page scrolling; `kick` grows with the scroll speed. */
  protected onNudge(_kick: number) {}

  /** Points in the world group that moving things can reach, which the framing keeps in view. */
  protected reach(): Vector3[] {
    return []
  }

  /** Puts everything back in its first state, for reduced motion. */
  protected rest() {}

  /**
   * Starts or stops the animation. A stopped scene keeps its state, so scrolling away and
   * back resumes it; `reset` returns it to the first frame instead.
   */
  setRunning(running: boolean, reset = false) {
    this.running = running
    cancelAnimationFrame(this.frame)
    this.frame = 0
    if (reset) {
      this.rest()
      this.played = -1
      this.shot = null
      this.lens.mix.x = this.lens.mix.v = 0
      this.applyLens()
      this.tick(0, this.clock.value)
    }
    if (running) {
      this.last = performance.now() / 1000
      this.frame = requestAnimationFrame(() => this.loop())
      this.playCue()
    } else {
      this.render()
    }
  }

  get isRunning() {
    return this.running
  }

  /** Marks the pointer's position; returns true when it is over something that answers. */
  hover(clientX: number, clientY: number) {
    const hit = this.pick(clientX, clientY)
    this.hovered = hit?.object ?? null
    this.onPointer(clientX, clientY)
    return hit !== null
  }

  unhover() {
    this.hovered = null
    this.onPointer(null, null)
  }

  press(clientX: number, clientY: number) {
    this.onPress(this.pick(clientX, clientY), clientX, clientY)
  }

  setHeld(held: boolean, clientX?: number, clientY?: number) {
    if (held === this.held) return
    this.held = held
    if (!held) this.onHoldEnd()
    else {
      this.onHoldStart(
        clientX === undefined || clientY === undefined ? null : this.pick(clientX, clientY),
      )
    }
  }

  dispose() {
    this.running = false
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    for (const fn of this.cleanup) fn()
    const textures = new Set<Texture>()
    const materials = new Set<Material>()
    this.scene.traverse((object) => {
      if (!(object instanceof Mesh)) return
      object.geometry.dispose()
      for (const material of [object.material].flat() as Material[]) materials.add(material)
    })
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && 'isTexture' in value) textures.add(value)
      }
      material.dispose()
    }
    for (const texture of textures) texture.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  /**
   * Makes an object answer the pointer under `name`. Small objects grow while hovered, so the
   * stage owns their scale: animate a child instead of the object itself.
   */
  protected register(object: Object3D, name: string, grow = true) {
    object.userData.hit = name
    object.userData.grow = grow
    object.userData.baseScale = object.scale.x
    this.interactive.push(object)
    return object
  }

  /** The registered object under a point on screen, if any. */
  protected pick(clientX: number, clientY: number): Hit | null {
    const box = this.renderer.domElement.getBoundingClientRect()
    if (!box.width || !box.height) return null
    const ndc = new Vector2(
      ((clientX - box.left) / box.width) * 2 - 1,
      -((clientY - box.top) / box.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.camera)
    for (const intersection of this.raycaster.intersectObjects(this.interactive, true)) {
      let object: Object3D | null = intersection.object
      let visible = true
      while (object && object.userData.hit === undefined) {
        visible &&= object.visible
        object = object.parent
      }
      if (object && visible && object.visible) {
        const point = this.world.worldToLocal(intersection.point.clone())
        return { name: object.userData.hit, object, point }
      }
    }
    return null
  }

  /** Where a ray from a point on screen meets the plane at height `y` in the world group. */
  protected toPlane(clientX: number, clientY: number, y: number) {
    this.world.updateMatrixWorld()
    const worldY = y + this.world.position.y
    const box = this.renderer.domElement.getBoundingClientRect()
    const ndc = new Vector2(
      ((clientX - box.left) / box.width) * 2 - 1,
      -((clientY - box.top) / box.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.camera)
    const { origin, direction } = this.raycaster.ray
    if (Math.abs(direction.y) < 1e-4) return null
    const point = origin.clone().addScaledVector(direction, (worldY - origin.y) / direction.y)
    return this.world.worldToLocal(point)
  }

  protected render() {
    if (this.compiled) this.renderer.render(this.scene, this.camera)
  }

  /**
   * Finds the extent of everything in the world group, plus what `reach` adds, as seen from
   * every angle the camera sways to. Objects marked `unframed` are left out.
   */
  private frameScene() {
    this.world.updateMatrixWorld(true)
    const points: Vector3[] = [...this.reach()].map((p) => this.world.localToWorld(p.clone()))
    const box = new Box3()
    const visit = (object: Object3D) => {
      if (object.userData.unframed || !object.visible) return
      const mesh = object as Mesh
      if (mesh.geometry) {
        if (object instanceof InstancedMesh) {
          object.computeBoundingBox()
          if (object.boundingBox) box.copy(object.boundingBox)
        } else {
          mesh.geometry.computeBoundingBox()
          if (mesh.geometry.boundingBox) box.copy(mesh.geometry.boundingBox)
        }
        for (let i = 0; i < 8; i++) {
          points.push(
            new Vector3(
              i & 1 ? box.max.x : box.min.x,
              i & 2 ? box.max.y : box.min.y,
              i & 4 ? box.max.z : box.min.z,
            ).applyMatrix4(object.matrixWorld),
          )
        }
      }
      for (const child of object.children) visit(child)
    }
    visit(this.world)
    if (!points.length) return

    new Box3().setFromPoints(points).getCenter(this.target)
    this.sun.position.copy(this.target).add(new Vector3(-7, 16, 9))
    this.sun.target.position.copy(this.target)

    const extent = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity }
    const view = new Vector3()
    for (const yaw of [-SWAY_YAW, 0, SWAY_YAW]) {
      for (const pitch of [-SWAY_PITCH, 0, SWAY_PITCH]) {
        this.placeCamera(yaw, pitch)
        this.camera.updateMatrixWorld()
        for (const point of points) {
          view.copy(point).applyMatrix4(this.camera.matrixWorldInverse)
          extent.left = Math.min(extent.left, view.x)
          extent.right = Math.max(extent.right, view.x)
          extent.bottom = Math.min(extent.bottom, view.y)
          extent.top = Math.max(extent.top, view.y)
        }
      }
    }
    this.extent = extent
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.container
    if (!width || !height) return
    // The extent is fitted to the parent box; the canvas may overhang it on every side by the
    // same amount, leaving room for whatever springs, hops or flies past the box.
    const box = this.container.parentElement
    const boxWidth = box?.clientWidth || width
    const boxHeight = box?.clientHeight || height
    this.renderer.setPixelRatio(LIMITS.pixelRatio)
    this.renderer.setSize(width, height, false)
    const { left, right, bottom, top } = this.extent
    let w = (right - left) * (1 + FRAME_MARGIN * 2)
    let h = (top - bottom) * (1 + FRAME_MARGIN * 2)
    if (w / h > boxWidth / boxHeight) h = (w * boxHeight) / boxWidth
    else w = (h * boxWidth) / boxHeight
    w *= width / boxWidth
    h *= height / boxHeight
    this.frustum = {
      cx: (left + right) / 2,
      cy: (bottom + top) / 2,
      w,
      h,
      boxH: (h * boxHeight) / height,
      bleed: (height - boxHeight) / 2 / height,
    }
    this.applyLens()
    this.render()
  }

  /**
   * Points the camera at the story's shot, or at the fitted view of the whole scene, or
   * somewhere between while it travels.
   */
  protected setShot(shot: Shot | null) {
    if (shot && this.lens.mix.x < 0.02) {
      this.lens.focus.copy(shot.focus)
      this.lens.span = shot.span
    }
    this.shot = shot
  }

  private applyLens() {
    const mix = Math.min(Math.max(this.lens.mix.x, 0), 1)
    const { cx, cy, w, h, boxH } = this.frustum
    this.camera.left = cx * (1 - mix) - w / 2
    this.camera.right = cx * (1 - mix) + w / 2
    this.camera.bottom = cy * (1 - mix) - h / 2
    this.camera.top = cy * (1 - mix) + h / 2
    const close = boxH / Math.max(this.lens.span, 0.1)
    this.focusWorld.copy(this.lens.focus)
    this.world.localToWorld(this.focusWorld)
    this.aim.copy(this.target).lerp(this.focusWorld, mix)
    this.placeCamera(this.orbit.yaw.x, this.orbit.pitch.x, this.aim, close ** mix)
    this.updateMask(mix)
  }

  /**
   * Fades the canvas edges while the camera is close, so the parts of the scene it crops
   * fade out instead of being cut off, and hides the overhang above and below the box.
   */
  private updateMask(mix: number) {
    const level = Math.round(mix * 40) / 40
    if (level === this.masked) return
    this.masked = level
    const style = this.container.style
    if (level === 0) {
      style.maskImage = ''
      return
    }
    const side = 10 * level
    const outer = this.frustum.bleed * 100 * level
    const inner = (this.frustum.bleed * 100 + 9) * level
    style.maskImage = `linear-gradient(to right, transparent, #000 ${side}%, #000 ${100 - side}%, transparent), linear-gradient(to bottom, transparent ${outer}%, #000 ${inner}%, #000 ${100 - inner}%, transparent ${100 - outer}%)`
    style.maskComposite = 'intersect'
  }

  private placeCamera(
    yawOffset = this.orbit.yaw.x,
    pitchOffset = this.orbit.pitch.x,
    center = this.target,
    zoom = 1,
  ) {
    const yaw = ISO_AZIMUTH + yawOffset
    const pitch = ISO_ELEVATION + pitchOffset
    this.camera.position.set(
      center.x + CAMERA_DISTANCE * Math.cos(pitch) * Math.sin(yaw),
      center.y + CAMERA_DISTANCE * Math.sin(pitch),
      center.z + CAMERA_DISTANCE * Math.cos(pitch) * Math.cos(yaw),
    )
    this.camera.lookAt(center)
    this.camera.zoom = this.orbit.zoom.x * zoom
    this.camera.updateProjectionMatrix()
  }

  private loop() {
    this.frame = 0
    if (!this.running) return
    // One clock for everything, so the motion is the same at any frame rate.
    const now = performance.now() / 1000
    if ((now - this.last) * 1000 < LIMITS.minFrameMs) {
      this.frame = requestAnimationFrame(() => this.loop())
      return
    }
    const dt = Math.min(Math.max(now - this.last, 0), MAX_STEP)
    this.last = now
    this.clock.value += dt
    const t = this.clock.value

    const [tiltX, tiltY] = this.readTilt()
    // A slow sway keeps the view alive on touch screens, which have no pointer to follow.
    step(this.orbit.yaw, tiltX * ORBIT_YAW + Math.sin(t * 0.21) * 0.06, 3, 1, dt)
    step(this.orbit.pitch, -tiltY * ORBIT_PITCH + Math.sin(t * 0.17) * 0.02, 3, 1, dt)
    step(this.orbit.zoom, this.held ? HELD_ZOOM : 1, 9, 0.6, dt)

    // The miniature floats, and settles after a scroll knocks it.
    step(this.float, 0, 4, 0.35, dt)
    this.world.position.y = Math.sin(t * 0.7) * 0.08 + this.float.x

    // The camera glides between the story's shots.
    const glide = 1 - Math.exp(-dt * 2.2)
    if (this.shot) {
      this.lens.focus.lerp(this.shot.focus, glide)
      this.lens.span += (this.shot.span - this.lens.span) * glide
    }
    step(this.lens.mix, this.shot ? 1 : 0, 1.1, 1, dt)
    this.world.updateMatrixWorld()
    this.applyLens()

    const ease = 1 - Math.exp(-dt * 14)
    for (const object of this.interactive) {
      if (!object.userData.grow) continue
      const base = object.userData.baseScale as number
      const goal = object === this.hovered ? base * HOVER_SCALE : base
      object.scale.setScalar(object.scale.x + (goal - object.scale.x) * ease)
    }

    this.tick(dt, t)
    this.render()
    this.frame = requestAnimationFrame(() => this.loop())
  }
}
