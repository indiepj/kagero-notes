import { useEffect, useState } from 'react'

const QUERY = '(min-width: 900px)'

function matches(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(QUERY).matches)
}

/** True when there is room for the note list and an open note side by side */
export function useWideLayout(): boolean {
  const [wide, setWide] = useState(matches)

  useEffect(() => {
    const media = window.matchMedia?.(QUERY)
    if (!media) return
    const update = () => setWide(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return wide
}
