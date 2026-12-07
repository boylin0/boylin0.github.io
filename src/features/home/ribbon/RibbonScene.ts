import {
  CatmullRomCurve3,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { WebGLCanvas } from '@/lib/scene/webgl'
import { APPS_ID, SKILLS_ID } from '@/lib/sections'

const MAX_DPR = 1.5
/** Largest canvas side, in device pixels, that every WebGL implementation accepts. */
const MAX_CANVAS_PX = 4096
const TUBULAR_SEGMENTS = 600
const RADIAL_SEGMENTS = 18
/** TubeGeometry stores six indices per radial step of each tubular segment. */
const INDICES_PER_SEGMENT = RADIAL_SEGMENTS * 6
const NARROW_WIDTH = 720
/** Space, in pixels, kept around the path so the tube and its lighting are not clipped. */
const CANVAS_MARGIN = 60
/** Fraction of the viewport height, from the top, that the tip of the ribbon follows. */
const TIP_LINE = 0.7
/** Share of the remaining distance the tip covers each frame, which smooths out wheel steps. */
const EASE = 0.12

/** Returns the page-space top, height and bottom padding of the element with the given id. */
function pageBox(id: string) {
  const element = document.getElementById(id)
  if (!element) return null
  const box = element.getBoundingClientRect()
  return {
    top: box.top + window.scrollY,
    height: box.height,
    paddingBottom: Number.parseFloat(getComputedStyle(element).paddingBottom),
  }
}

/** Returns the page-space top and height of the card images in the carousel of the given section. */
function cardBand(id: string) {
  const item = document.querySelector(`#${id} .carousel > li`)
  if (!item) return null
  const box = item.getBoundingClientRect()
  return { top: box.top + window.scrollY, height: (box.width * 10) / 16 }
}

/** Builds the ribbon path in page pixels, with y pointing up as three.js expects. */
function buildPath() {
  // The ribbon leaves from the empty space under the section that comes before the apps.
  const before = pageBox(SKILLS_ID)
  const apps = pageBox(APPS_ID)
  if (!before || !apps) return null
  // The ribbon is background, so it spans the whole window rather than the content column.
  const width = document.documentElement.clientWidth
  const x = (fraction: number) => width * fraction

  const beforeBottom = before.top + before.height
  const cards = cardBand(APPS_ID)
  if (!cards) return null
  const titleMiddle = (apps.top + cards.top) / 2
  const cardsMiddle = cards.top + cards.height / 2
  // The ribbon crosses text only between the apps heading and its aside, and otherwise runs
  // through empty space or behind the opaque card images.
  const lead = beforeBottom - before.paddingBottom * 0.8
  const points: [number, number, number][] = [
    [x(1.08), lead, 0],
    [x(0.78), beforeBottom - before.paddingBottom * 0.3, 20],
    // Narrow screens stack the heading over its aside, so the ribbon passes them off screen.
    [width < NARROW_WIDTH ? x(1.12) : x(0.55), titleMiddle, -20],
    [x(0.7), cards.top + cards.height * 0.3, 10],
    [x(0.4), cardsMiddle, -10],
    [x(0.2), cards.top + cards.height * 0.7, 10],
    [x(-0.08), cardsMiddle, 0],
  ]
  return {
    curve: new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, -y, z))),
    start: lead,
    end: cards.top + cards.height,
  }
}

/**
 * A cobalt tube drawn in page pixels behind the content. Its canvas sits in the page and
 * scrolls with it, so scrolling itself never redraws; only the growing tip does.
 */
export class RibbonScene {
  /** Builds the ribbon and compiles its shader without blocking where the browser supports it. */
  static async create(container: HTMLElement, gl: WebGLCanvas, color: string, full: boolean) {
    const ribbon = new RibbonScene(container, gl, color, full)
    try {
      await ribbon.renderer.compileAsync(ribbon.scene, ribbon.camera)
    } catch (error) {
      ribbon.dispose()
      throw error
    }
    ribbon.compiled = true
    ribbon.tick()
    return ribbon
  }

  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new OrthographicCamera(0, 1, 0, -1, -1000, 1000)
  private readonly material: MeshStandardMaterial
  private readonly mesh: Mesh
  /** A sphere on the open end of the tube, so the growing tip reads as a rounded head. */
  private readonly tip: Mesh
  private geometry: TubeGeometry | null = null
  private curve: CatmullRomCurve3 | null = null
  private range = { start: 0, end: 1 }
  private progress = 0
  private frame = 0
  private buildFrame = 0
  /** Rendering waits until the shader is compiled, so the first frame does not block. */
  private compiled = false
  private readonly cleanup: (() => void)[] = []

  private constructor(
    private readonly container: HTMLElement,
    gl: WebGLCanvas,
    color: string,
    /** Shows the whole ribbon at once instead of growing it with the scroll position. */
    private full: boolean,
  ) {
    this.renderer = new WebGLRenderer({ ...gl, alpha: true })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    container.append(this.renderer.domElement)

    this.scene.add(new HemisphereLight(0xffffff, color, 1.4))
    const sun = new DirectionalLight(0xffffff, 2.2)
    sun.position.set(-0.4, 1, 1.2)
    this.scene.add(sun)

    this.material = new MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.08 })
    this.mesh = new Mesh(undefined, this.material)
    this.tip = new Mesh(undefined, this.material)
    this.scene.add(this.mesh, this.tip)

    this.listen()
    this.build()
  }

  setFull(full: boolean) {
    this.full = full
    this.scheduleTick()
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    cancelAnimationFrame(this.buildFrame)
    for (const fn of this.cleanup) fn()
    this.geometry?.dispose()
    this.tip.geometry.dispose()
    this.material.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private listen() {
    let alive = true
    document.fonts.ready.then(() => {
      if (alive) this.scheduleBuild()
    })

    const observer = new ResizeObserver(() => this.scheduleBuild())
    for (const id of [SKILLS_ID, APPS_ID]) {
      const element = document.getElementById(id)
      if (element) observer.observe(element)
    }
    observer.observe(document.body)

    const onScroll = () => this.scheduleTick()
    const onResize = () => this.scheduleBuild()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    this.cleanup.push(() => {
      alive = false
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
    })
  }

  private scheduleBuild() {
    if (!this.buildFrame) this.buildFrame = requestAnimationFrame(() => this.build())
  }

  private scheduleTick() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.tick())
  }

  private build() {
    this.buildFrame = 0
    const path = buildPath()
    if (!path) return
    const width = document.documentElement.clientWidth
    const radius = width < NARROW_WIDTH ? 9 : 15

    // The canvas covers only the band the path runs through.
    let minY = Number.POSITIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const point of path.curve.getPoints(200)) {
      minY = Math.min(minY, -point.y)
      maxY = Math.max(maxY, -point.y)
    }
    const top = Math.floor(minY - radius - CANVAS_MARGIN)
    const height = Math.ceil(maxY - minY + 2 * (radius + CANVAS_MARGIN))
    this.container.style.top = `${top}px`
    this.container.style.height = `${height}px`

    const dpr = Math.min(
      window.devicePixelRatio,
      MAX_DPR,
      MAX_CANVAS_PX / height,
      MAX_CANVAS_PX / width,
    )
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(width, height, false)
    this.camera.right = width
    this.camera.top = -top
    this.camera.bottom = -(top + height)
    this.camera.updateProjectionMatrix()

    this.geometry?.dispose()
    this.geometry = new TubeGeometry(path.curve, TUBULAR_SEGMENTS, radius, RADIAL_SEGMENTS)
    this.mesh.geometry = this.geometry
    this.tip.geometry.dispose()
    this.tip.geometry = new SphereGeometry(radius, 24, 16)
    this.curve = path.curve
    this.range = { start: path.start, end: path.end }
    this.tick()
  }

  /** Eases the drawn length toward the scroll position and renders, one frame at a time. */
  private tick() {
    this.frame = 0
    const { start, end } = this.range
    const target = this.full
      ? 1
      : Math.min(
          Math.max((window.scrollY + window.innerHeight * TIP_LINE - start) / (end - start), 0),
          1,
        )
    const gap = target - this.progress
    this.progress = this.full || Math.abs(gap) < 0.0005 ? target : this.progress + gap * EASE

    if (this.geometry && this.curve) {
      const segments = Math.floor(this.progress * TUBULAR_SEGMENTS)
      this.geometry.setDrawRange(0, segments * INDICES_PER_SEGMENT)
      this.tip.visible = segments > 0
      this.curve.getPointAt(segments / TUBULAR_SEGMENTS, this.tip.position)
    }
    if (this.compiled) this.renderer.render(this.scene, this.camera)
    if (this.progress !== target) this.scheduleTick()
  }
}
