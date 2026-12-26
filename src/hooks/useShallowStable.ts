import { useRef } from 'react'

/** The same object again while none of its values changed, so that nobody is drawn again for it */
export function useShallowStable<T extends object>(next: T): T {
  const ref = useRef(next)
  const before = ref.current
  const keys = Object.keys(next) as (keyof T)[]
  if (before !== next && keys.some((key) => !Object.is(before[key], next[key]))) ref.current = next
  return ref.current
}
