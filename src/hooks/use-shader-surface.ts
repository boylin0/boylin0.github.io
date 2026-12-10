import { useEffect, useState } from 'react'
import { afterLoadIdle } from '@/lib/idle'
import { isConstrainedDevice } from '@/lib/scene/webgl'

type ShaderSurface = {
  /** WebGL 2 runs at full speed here, so a Paper Shaders component can mount. */
  ready: boolean
  /** Render limits for the Paper Shaders `minPixelRatio` and `maxPixelCount` props. */
  minPixelRatio: number
  maxPixelCount: number
}

let supported: boolean | undefined

/** Paper Shaders throws inside an effect without WebGL 2, so this is checked before it mounts. */
function supportsWebGL2(): boolean {
  if (supported === undefined) {
    const context = document
      .createElement('canvas')
      .getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    supported = context !== null
    context?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return supported
}

/** Decides, once the page is idle, whether a decorative shader may mount and at what resolution. */
export function useShaderSurface(): ShaderSurface {
  const [surface, setSurface] = useState<ShaderSurface>({
    ready: false,
    minPixelRatio: 1,
    maxPixelCount: 0,
  })

  useEffect(
    () =>
      afterLoadIdle(() => {
        if (!supportsWebGL2()) return
        const constrained = isConstrainedDevice()
        setSurface({
          ready: true,
          minPixelRatio: constrained ? 1 : 1.5,
          maxPixelCount: constrained ? 1280 * 720 : 1920 * 1080 * 2,
        })
      }),
    [],
  )

  return surface
}
