import {
  CanvasTexture,
  Color,
  DataTexture,
  type Material,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  SRGBColorSpace,
  type Texture,
} from 'three'

/** The home page tokens, plus the darker steps the dioramas need for depth. */
export const PALETTE = {
  paper: '#ffffff',
  ink: '#eef0fb',
  lilac: '#d3cdf0',
  soft: '#c9cdff',
  periwinkle: '#9aa3ff',
  cobalt: '#4655ff',
  deep: '#2a33b8',
  navy: '#1b1e3a',
  mask: '#262c7e',
  dusk: '#23264a',
  night: '#12131a',
  iris: '#8b94f7',
  muted: '#8d92a8',
  edge: '#57536e',
} as const

/** A shared clock uniform; every shader that moves reads it, so a frozen clock freezes them. */
export type Clock = { value: number }

let ramp: DataTexture | null = null

/** Four soft steps of light, so surfaces read as illustrated bands rather than plastic. */
function toonRamp() {
  if (!ramp) {
    ramp = new DataTexture(new Uint8Array([90, 150, 215, 255]), 4, 1, RedFormat)
    ramp.minFilter = NearestFilter
    ramp.magFilter = NearestFilter
    ramp.needsUpdate = true
  }
  return ramp
}

type ToonOptions = {
  emissive?: string
  emissiveIntensity?: number
  map?: Texture
  transparent?: boolean
  opacity?: number
}

/** A matte, banded material in one palette colour. */
export function toon(color: string, options: ToonOptions = {}) {
  return new MeshToonMaterial({
    color,
    gradientMap: toonRamp(),
    emissive: options.emissive ? new Color(options.emissive) : new Color(0),
    emissiveIntensity: options.emissiveIntensity ?? 1,
    map: options.map ?? null,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
  })
}

/**
 * Sways a material's vertices with the clock, more the farther they sit above the mesh origin,
 * or below it when `hanging`. Meshes and instances sway out of step by their position.
 */
export function withWind<T extends Material>(
  material: T,
  clock: Clock,
  strength: number,
  hanging = false,
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock
    shader.uniforms.uWind = { value: strength }
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWind;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 windPhase = (modelMatrix * instanceMatrix[3]).xz;
      #else
        vec2 windPhase = modelMatrix[3].xz;
      #endif
      float windHeight = max(${hanging ? '-' : ''}transformed.y, 0.0);
      transformed.x += sin(uTime * 1.9 + windPhase.x * 0.8 + windPhase.y * 0.5) * windHeight * uWind;
      transformed.z += cos(uTime * 1.4 + windPhase.x * 0.4) * windHeight * uWind * 0.6;`,
      )
  }
  material.customProgramCacheKey = () => `wind-${strength}-${hanging}`
  return material
}

/** Text drawn on a canvas, for labels and legends. */
export function textTexture(
  text: string,
  {
    size = 96,
    color = PALETTE.soft,
    background,
    weight = 600,
    padding = 0.35,
  }: { size?: number; color?: string; background?: string; weight?: number; padding?: number } = {},
) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas unavailable')
  const font = `${weight} ${size}px "Bricolage Grotesque", system-ui, sans-serif`
  context.font = font
  const width = Math.ceil(context.measureText(text).width + size * padding * 2)
  const height = Math.ceil(size * (1 + padding * 2))
  canvas.width = width
  canvas.height = height
  if (background) {
    context.fillStyle = background
    const radius = height / 2
    context.beginPath()
    context.roundRect(0, 0, width, height, radius)
    context.fill()
  }
  context.font = font
  context.fillStyle = color
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, width / 2, height / 2 + size * 0.04)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return { texture, aspect: width / height }
}
