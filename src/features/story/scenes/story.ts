import {
  Box3,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { type Spring, step } from '@/lib/scene/Stage'

/** How often a screen redraws, in frames per second. */
const SCREEN_RATE = 15

/**
 * A prop that belongs to some beats of the story: it pops in with an overshoot while `shown`
 * and shrinks away otherwise. Hidden props still count toward the framing through `corners`.
 */
export class Cue {
  readonly spring: Spring = { x: 0, v: 0 }
  shown = false
  /** The prop's bounding box at full size, in its parent's space. */
  readonly corners: Vector3[]

  constructor(
    readonly object: Object3D,
    private readonly size = 1,
  ) {
    object.scale.setScalar(size)
    object.updateWorldMatrix(true, true)
    this.corners = boxCorners(new Box3().setFromObject(object))
    this.apply()
  }

  /** Seconds since it was last shown, kept by `update`. */
  age = 0

  update(dt: number) {
    if (this.shown) this.age += dt
    else this.age = 0
    step(this.spring, this.shown ? 1 : 0, 7, 0.42, dt)
    this.apply()
  }

  /** Shows or hides it at once, without the pop. */
  set(shown: boolean) {
    this.shown = shown
    this.spring.x = shown ? 1 : 0
    this.spring.v = 0
    this.age = 0
    this.apply()
  }

  private apply() {
    const scale = Math.max(this.spring.x, 0)
    this.object.visible = scale > 0.005
    this.object.scale.setScalar(Math.max(scale, 0.0001) * this.size)
  }
}

/** The eight corners of a box. */
export function boxCorners(box: Box3) {
  const corners: Vector3[] = []
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) corners.push(new Vector3(x, y, z))
    }
  }
  return corners
}

/**
 * A flat screen drawn on a 2D canvas: `draw` paints it, at most `SCREEN_RATE` times a second,
 * with the seconds since the screen's content last changed.
 */
export class Screen {
  readonly mesh: Mesh
  readonly context: CanvasRenderingContext2D
  private readonly texture: CanvasTexture
  private drawnAt = Number.NEGATIVE_INFINITY

  constructor(width: number, height: number, pixels: number) {
    const canvas = document.createElement('canvas')
    canvas.width = pixels
    canvas.height = Math.round((pixels * height) / width)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('2D canvas unavailable')
    this.context = context
    this.texture = new CanvasTexture(canvas)
    this.texture.colorSpace = SRGBColorSpace
    this.texture.anisotropy = 4
    this.mesh = new Mesh(
      new PlaneGeometry(width, height),
      new MeshBasicMaterial({ map: this.texture, toneMapped: false }),
    )
  }

  /** Redraws when the last frame is old enough, or at once when `force` is set. */
  update(t: number, draw: (context: CanvasRenderingContext2D, t: number) => void, force = false) {
    if (!force && t - this.drawnAt < 1 / SCREEN_RATE && t >= this.drawnAt) return
    this.drawnAt = t
    draw(this.context, t)
    this.texture.needsUpdate = true
  }
}

/** The font every screen uses, at `size` pixels. */
export function screenFont(size: number, weight = 600) {
  return `${weight} ${size}px "Bricolage Grotesque", system-ui, sans-serif`
}
