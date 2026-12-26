import { ACCEPTED_LEVEL } from '@/lib/passwordStrength'

/** Ink for a level that is accepted, red for one that is not */
export function strengthTextClass(score: number, ready: boolean): string {
  if (!ready) return 'text-[var(--kagero-muted)]'
  return score >= ACCEPTED_LEVEL ? 'text-[var(--kagero-accent)]' : 'text-[var(--kagero-warn)]'
}

export function strengthBarClass(score: number, filled: boolean): string {
  if (!filled) return 'bg-[var(--kagero-muted)]/15'
  return score >= ACCEPTED_LEVEL ? 'bg-[var(--kagero-accent)]' : 'bg-[var(--kagero-warn)]'
}
