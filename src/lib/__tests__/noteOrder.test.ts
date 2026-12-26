import { describe, expect, it } from 'vitest'
import { compareByOrder, type Orderable, orderOf, planMove } from '../noteOrder'

const NOW = Date.parse('2026-12-24T00:00:00.000Z')
const note = (id: string, order?: number, created_at = '2026-12-01T00:00:00.000Z'): Orderable => ({
  id,
  order,
  created_at
})

function move(list: Orderable[], id: string, to: number): string[] {
  const changes = planMove(list, id, to, NOW)
  return list
    .map((n) => (changes.has(n.id) ? { ...n, order: changes.get(n.id) } : n))
    .sort(compareByOrder)
    .map((n) => n.id)
}

describe('noteOrder', () => {
  it('treats notes without a position as placed when they were created', () => {
    const list = [
      note('old', undefined, '2026-01-01T00:00:00.000Z'),
      note('new', undefined, '2026-06-01T00:00:00.000Z'),
      note('placed', NOW),
      note('broken', Number.NaN, 'not a date')
    ].sort(compareByOrder)
    expect(list.map((n) => n.id)).toEqual(['placed', 'new', 'old', 'broken'])
    expect(orderOf({ order: 'x', created_at: '1970-01-01T00:00:01.000Z' })).toBe(1000)
  })

  it('puts a note exactly where it was dropped, for every pair of places', () => {
    const list = ['a', 'b', 'c', 'd', 'e'].map((id, i) => note(id, 5000 - i * 1000))
    for (let from = 0; from < 5; from++) {
      for (let to = 0; to < 5; to++) {
        const expected = list.map((n) => n.id)
        expected.splice(to, 0, expected.splice(from, 1)[0]!)
        expect(move(list, list[from]!.id, to)).toEqual(expected)
      }
    }
  })

  it('rewrites only the moved note, and nothing when it stays', () => {
    const list = ['a', 'b', 'c'].map((id, i) => note(id, 3000 - i * 1000))
    expect([...planMove(list, 'c', 1, NOW).keys()]).toEqual(['c'])
    expect(planMove(list, 'b', 1, NOW).size).toBe(0)
    expect(planMove(list, 'missing', 0, NOW).size).toBe(0)
  })

  it('spaces the list out again when two neighbours leave no room', () => {
    const list = ['a', 'b', 'c'].map((id) => note(id, 1000))
    expect(move(list, 'c', 1)).toEqual(['a', 'c', 'b'])
  })

  it('keeps the order through hundreds of moves into the same gap', () => {
    let list = ['a', 'b', 'c', 'd'].map((id, i) => note(id, NOW - i * 1000))
    for (let i = 0; i < 300; i++) {
      const ids = list.map((n) => n.id)
      const moved = ids[3]!
      const expected = [ids[0], moved, ids[1], ids[2]]
      const changes = planMove(list, moved, 1, NOW)
      list = list
        .map((n) => (changes.has(n.id) ? { ...n, order: changes.get(n.id) } : n))
        .sort(compareByOrder)
      expect(list.map((n) => n.id)).toEqual(expected)
    }
  })
})
