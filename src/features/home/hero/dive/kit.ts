import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { PALETTE, textTexture, toon } from '@/lib/scene/materials'

/** Geometry shared by every layer; meshes scale these unit shapes to size. */
export const SHAPES = {
  box: new BoxGeometry(1, 1, 1),
  rounded: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
  cylinder: new CylinderGeometry(0.5, 0.5, 1, 20),
  sphere: new SphereGeometry(0.5, 14, 10),
  pyramid: new CylinderGeometry(0, 0.5, 1, 4),
  plane: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
}

/** Matte materials in the home page palette, plus a few unlit ones that read as light. */
export const MATS = {
  plate: toon(PALETTE.dusk),
  rim: toon(PALETTE.navy),
  night: toon(PALETTE.night),
  paper: toon(PALETTE.paper),
  ink: toon(PALETTE.ink),
  lilac: toon(PALETTE.lilac),
  soft: toon(PALETTE.soft),
  periwinkle: toon(PALETTE.periwinkle),
  cobalt: toon(PALETTE.cobalt),
  deep: toon(PALETTE.deep),
  muted: toon(PALETTE.muted),
  metal: toon('#b9bed6'),
  gold: toon('#e2b65a'),
  close: toon('#ff6159'),
  minimize: toon('#ffbd2e'),
  zoom: toon('#28c840'),
  glow: new MeshBasicMaterial({ color: new Color(PALETTE.soft).multiplyScalar(1.6) }),
  glowCobalt: new MeshBasicMaterial({ color: new Color(PALETTE.periwinkle).multiplyScalar(1.3) }),
  off: new MeshBasicMaterial({ color: PALETTE.mask }),
}

export function disposeKit() {
  for (const geometry of Object.values(SHAPES)) geometry.dispose()
  for (const material of Object.values(MATS)) material.dispose()
}

/** x, y and z; plain arrays keep the layer tables short. */
type Vec3 = readonly number[]

const x = (v: Vec3) => v[0] ?? 0
const y = (v: Vec3) => v[1] ?? 0
const z = (v: Vec3) => v[2] ?? 0

/** A unit shape scaled to `size` and placed with its base on `at`, so y is the bottom face. */
export function block(
  parent: Object3D,
  material: Material,
  size: Vec3,
  at: Vec3,
  shape: keyof typeof SHAPES = 'box',
) {
  const mesh = new Mesh(SHAPES[shape], material)
  mesh.scale.set(x(size), y(size), z(size))
  mesh.position.set(x(at), y(at) + y(size) / 2, z(at))
  parent.add(mesh)
  return mesh
}

const matrix = new Matrix4()
const quaternion = new Quaternion()
const position = new Vector3()
const scale = new Vector3()

/** Many boxes in one draw call; each entry is a size and a base position as in `block`. */
export function boxes(
  parent: Object3D,
  material: Material,
  items: readonly (readonly [Vec3, Vec3])[],
  shape: keyof typeof SHAPES = 'box',
) {
  const mesh = new InstancedMesh(SHAPES[shape], material, items.length)
  items.forEach(([size, at], i) => {
    setInstance(mesh, i, size, at)
  })
  parent.add(mesh)
  return mesh
}

/** Places one instance with its base on `at`. */
export function setInstance(mesh: InstancedMesh, i: number, size: Vec3, at: Vec3, turn = 0) {
  quaternion.setFromAxisAngle(position.set(0, 1, 0), turn)
  position.set(x(at), y(at) + y(size) / 2, z(at))
  scale.set(x(size), y(size), z(size))
  mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale))
  mesh.instanceMatrix.needsUpdate = true
}

/** A flat label lying on the layer, facing up. */
export function label(
  parent: Object3D,
  text: string,
  height: number,
  at: Vec3,
  options: Parameters<typeof textTexture>[1] = {},
) {
  const { texture, aspect } = textTexture(text, { padding: 0.1, ...options })
  const material = new MeshBasicMaterial({ map: texture, transparent: true, side: DoubleSide })
  const mesh = new Mesh(SHAPES.plane, material)
  mesh.scale.set(height * aspect, 1, height)
  mesh.position.set(x(at), y(at), z(at))
  parent.add(mesh)
  return {
    mesh,
    dispose: () => {
      material.dispose()
      texture.dispose()
    },
  }
}

/** A canvas the layer redraws, shown on a flat plane. */
export function canvasPanel(parent: Object3D, width: number, depth: number, pixels: number) {
  const canvas = document.createElement('canvas')
  canvas.width = pixels
  canvas.height = Math.round((pixels * depth) / width)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas unavailable')
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  const material = new MeshBasicMaterial({ map: texture, transparent: true })
  const mesh = new Mesh(SHAPES.plane, material)
  mesh.scale.set(width, 1, depth)
  parent.add(mesh)
  return {
    mesh,
    canvas,
    context,
    texture,
    dispose: () => {
      material.dispose()
      texture.dispose()
    },
  }
}
