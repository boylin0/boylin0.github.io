import { Children, type CSSProperties, cloneElement, isValidElement, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * - `rise`: each word slides up and untilts from behind a mask, for headings.
 * - `chars`: like `rise`, one character at a time.
 * - `fade`: each word drifts up while fading in, for body text.
 */
export type RevealVariant = 'rise' | 'chars' | 'fade'

/** Splits words at whitespace and between CJK characters, so CJK text can still wrap. */
const WORD_BREAK = /(\s+|[　-鿿豈-﫿＀-￯])/

function delayStyle(delay: number): CSSProperties {
  return { '--delay': `${delay}ms` } as CSSProperties
}

function itemStyle(index: number): CSSProperties {
  return { '--i': index } as CSSProperties
}

function splitText(text: string, variant: RevealVariant, counter: { i: number }): ReactNode[] {
  return text.split(WORD_BREAK).map((part) => {
    if (!part || /^\s+$/.test(part)) return part
    if (variant === 'fade') {
      const i = counter.i++
      return (
        <span key={i} className="reveal-item" style={itemStyle(i)}>
          {part}
        </span>
      )
    }
    const chars = variant === 'chars' ? Array.from(part) : [part]
    return (
      <span key={counter.i} className="reveal-mask">
        {chars.map((char) => {
          const i = counter.i++
          return (
            <span key={i} className="reveal-item" style={itemStyle(i)}>
              {char}
            </span>
          )
        })}
      </span>
    )
  })
}

function split(node: ReactNode, variant: RevealVariant, counter: { i: number }): ReactNode {
  return Children.map(node, (child) => {
    if (typeof child === 'string' || typeof child === 'number') {
      return splitText(String(child), variant, counter)
    }
    if (isValidElement<{ children?: ReactNode }>(child) && child.props.children !== undefined) {
      return cloneElement(child, undefined, split(child.props.children, variant, counter))
    }
    return child
  })
}

/**
 * Text that animates in each time it scrolls into view.
 *
 * Split variants render a screen reader copy next to an `aria-hidden` animated copy, so
 * `children` must not contain links or other focusable elements: put `Reveal` inside them.
 */
export function Reveal({
  children,
  variant = 'fade',
  delay = 0,
}: {
  children: ReactNode
  variant?: RevealVariant
  /** Milliseconds to wait after the element comes into view. */
  delay?: number
}) {
  return (
    <>
      <span className="sr-only select-none">{children}</span>
      <span aria-hidden="true" className="reveal" data-variant={variant} style={delayStyle(delay)}>
        {split(children, variant, { i: 0 })}
      </span>
    </>
  )
}

/**
 * A block that drifts up and fades in as one piece each time it scrolls into view, for
 * buttons and labels that change after rendering.
 */
export function RevealBox({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode
  className?: string
  /** Milliseconds to wait after the element comes into view. */
  delay?: number
}) {
  return (
    <div className={cn('reveal-box', className)} style={delayStyle(delay)}>
      {children}
    </div>
  )
}
