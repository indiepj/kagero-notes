/**
 * The order of the note list. Each note carries its own position inside its encrypted payload,
 * so the order syncs with the notes and moving one note rewrites only that note.
 *
 * Positions are millisecond timestamps, highest first. A new note takes the current time and so
 * lands on top without any other note being rewritten. Notes written before this existed
 * have no position and count as placed when they were created.
 */
export interface Orderable {
  id: string
  order?: number
  created_at: string
}

export function isValidOrder(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function orderOf(note: { order?: unknown; created_at: string }): number {
  if (isValidOrder(note.order)) return note.order
  const created = new Date(note.created_at).getTime()
  return Number.isNaN(created) ? 0 : created
}

export function compareByOrder(a: Orderable, b: Orderable): number {
  const diff = orderOf(b) - orderOf(a)
  if (diff !== 0) return diff
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

const STEP = 60_000

/** A position above every note given, for one that was just added or brought back */
export function orderOnTop(notes: Orderable[], now = Date.now()): number {
  return notes.reduce((top, n) => Math.max(top, orderOf(n) + 1), now)
}

/** Move `noteId` to `toIndex` of an already sorted list. Returns only the positions to rewrite. */
export function planMove(
  sorted: Orderable[],
  noteId: string,
  toIndex: number,
  now = Date.now()
): Map<string, number> {
  const from = sorted.findIndex((n) => n.id === noteId)
  const to = Math.max(0, Math.min(sorted.length - 1, toIndex))
  const moved = sorted[from]
  if (!moved || from === to) return new Map()

  const rest = sorted.filter((n) => n.id !== noteId)
  const above = rest[to - 1]
  const below = rest[to]

  if (!above && below) return new Map([[noteId, orderOnTop([below], now)]])
  if (above && !below) return new Map([[noteId, orderOf(above) - STEP]])
  if (above && below) {
    const high = orderOf(above)
    const low = orderOf(below)
    const middle = low + (high - low) / 2
    if (middle < high && middle > low) return new Map([[noteId, middle]])
  }

  // No room left between the two neighbours: space the whole list out again
  const next = [...rest.slice(0, to), moved, ...rest.slice(to)]
  const top = Math.max(now, orderOf(sorted[0] ?? moved))
  return new Map(next.map((n, i) => [n.id, top - i * STEP]))
}
