import { useEffect, useRef, useState } from 'react'
import { GITHUB_USER } from '@/lib/site'
import { cn } from '@/lib/utils'

/**
 * The GitHub profile picture, over the initials that show while it loads or if it fails.
 * `size` is the largest width it is shown at, in CSS pixels; GitHub serves it at twice that
 * for 2x screens.
 */
export function Avatar({ className, size }: { className?: string; size: number }) {
  const pixels = size * 2
  const [failed, setFailed] = useState(false)
  const imageRef = useRef<HTMLImageElement>(null)

  // The prerendered image can fail before React attaches onError.
  useEffect(() => {
    const image = imageRef.current
    if (image?.complete && image.naturalWidth === 0) setFailed(true)
  }, [])

  return (
    <div className={cn('bg-cobalt relative shrink-0 overflow-hidden rounded-full', className)}>
      <span
        aria-hidden="true"
        className="text-paper absolute inset-0 flex items-center justify-center text-[40cqw] font-semibold"
      >
        B0
      </span>
      {!failed && (
        <img
          ref={imageRef}
          src={`https://avatars.githubusercontent.com/${GITHUB_USER}?s=${pixels}`}
          alt=""
          width={pixels}
          height={pixels}
          fetchPriority="high"
          onError={() => setFailed(true)}
          className="relative size-full object-cover"
        />
      )}
    </div>
  )
}
