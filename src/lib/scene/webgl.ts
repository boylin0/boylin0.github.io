export type WebGLCanvas = { canvas: HTMLCanvasElement; context: WebGL2RenderingContext }

/**
 * Creates a canvas with a WebGL 2 context for three.js. Software renderers cannot keep up with
 * the home page scenes, so this returns null when only one is available.
 */
export function createWebGLCanvas(attributes: WebGLContextAttributes): WebGLCanvas | null {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', {
    ...attributes,
    failIfMajorPerformanceCaveat: true,
  })
  if (!context) return null
  canvas.style.display = 'block'
  return { canvas, context }
}

/** Frees a context that never reached three.js, instead of waiting for garbage collection. */
export function releaseWebGLCanvas({ context }: WebGLCanvas) {
  context.getExtension('WEBGL_lose_context')?.loseContext()
}

/** Phones and devices with four cores or fewer. Read in the browser only. */
export function isConstrainedDevice() {
  return (
    window.matchMedia('(max-width: 47.99rem)').matches || (navigator.hardwareConcurrency ?? 8) <= 4
  )
}

/**
 * Phones and low-core devices render fewer pixels and half as many frames, which keeps the
 * scenes from crowding out input handling there. Read in the browser only.
 */
export function renderLimits(maxPixelRatio: number) {
  const constrained = isConstrainedDevice()
  return {
    pixelRatio: Math.min(window.devicePixelRatio, constrained ? 1.25 : maxPixelRatio),
    /** Shortest gap between rendered frames, in milliseconds. */
    minFrameMs: constrained ? 1000 / 30 - 2 : 0,
  }
}
