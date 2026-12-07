import { type BufferGeometry, type Material, Mesh, type Object3D, Vector3 } from 'three'

export type Emission = {
  position: Vector3
  velocity?: Vector3
  life: number
  /** Downward acceleration, in units per second squared. */
  gravity?: number
  /** Spin around the vertical axis, in radians per second. */
  spin?: number
  scale?: number
  /** How much the particle grows over its life, as a share of its scale. */
  grow?: number
  /** Share of the velocity lost per second. */
  drag?: number
}

type Particle = Required<Emission> & { mesh: Mesh; span: number }

/**
 * A fixed pool of identical meshes that fly, spin and fade. Fading pools give each mesh its
 * own copy of the material so their opacity can differ.
 */
export class Particles {
  private readonly items: Particle[] = []

  constructor(
    parent: Object3D,
    geometry: BufferGeometry,
    material: Material | Material[],
    count: number,
    private readonly fade = false,
  ) {
    for (let i = 0; i < count; i++) {
      const own = fade && !Array.isArray(material) ? material.clone() : material
      if (fade && !Array.isArray(own)) own.transparent = true
      const mesh = new Mesh(geometry, own)
      mesh.visible = false
      parent.add(mesh)
      this.items.push({
        mesh,
        position: mesh.position,
        velocity: new Vector3(),
        life: 0,
        span: 1,
        gravity: 0,
        spin: 0,
        scale: 1,
        grow: 0,
        drag: 0,
      })
    }
  }

  emit(emission: Emission) {
    const item = this.items.find((p) => !p.mesh.visible)
    if (!item) return
    item.mesh.position.copy(emission.position)
    item.velocity.copy(emission.velocity ?? new Vector3())
    item.life = item.span = emission.life
    item.gravity = emission.gravity ?? 0
    item.spin = emission.spin ?? 0
    item.scale = emission.scale ?? 1
    item.grow = emission.grow ?? 0
    item.drag = emission.drag ?? 0
    item.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0)
    item.mesh.scale.setScalar(0.001)
    item.mesh.visible = true
  }

  update(dt: number) {
    for (const item of this.items) {
      if (!item.mesh.visible) continue
      item.life -= dt
      if (item.life <= 0) {
        item.mesh.visible = false
        continue
      }
      item.velocity.y -= item.gravity * dt
      item.velocity.multiplyScalar(Math.max(0, 1 - item.drag * dt))
      item.mesh.position.addScaledVector(item.velocity, dt)
      item.mesh.rotation.y += item.spin * dt
      const left = item.life / item.span
      const age = 1 - left
      // Pop in over the first tenth, then fade out, or shrink away if the pool cannot fade.
      const pop = Math.min(age * 10, 1)
      const out = this.fade ? 1 : Math.min(left * 3, 1)
      item.mesh.scale.setScalar(item.scale * pop * out * (1 + item.grow * age))
      if (this.fade) (item.mesh.material as Material).opacity = Math.min(left * 1.5, 1)
    }
  }

  clear() {
    for (const item of this.items) item.mesh.visible = false
  }
}
