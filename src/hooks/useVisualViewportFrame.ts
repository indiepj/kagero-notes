import { useEffect, useState } from 'react'

interface VisualViewportFrame {
  /** Visible height in px (shrinks while the software keyboard is shown) */
  height: number
  /** How far the visible area is scrolled down within the layout viewport, in px */
  offsetTop: number
}

/**
 * Tracks the visible area (window.visualViewport) on phones so full-screen
 * modals can sit exactly inside it: while the software keyboard is shown the
 * area gets shorter, and iOS may also scroll it down to reveal the focused
 * field. Returns null on wide screens, without the API, or when inactive.
 */
export function useVisualViewportFrame(active: boolean): VisualViewportFrame | null {
  const [frame, setFrame] = useState<VisualViewportFrame | null>(null)

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      setFrame(null)
      return
    }

    const vv = window.visualViewport
    const update = () => {
      if (window.innerWidth >= 640) {
        setFrame(null)
        return
      }
      const next = { height: Math.round(vv.height), offsetTop: Math.round(vv.offsetTop) }
      setFrame((prev) =>
        prev && prev.height === next.height && prev.offsetTop === next.offsetTop ? prev : next
      )
    }

    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [active])

  return frame
}
