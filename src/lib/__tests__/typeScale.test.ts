import { describe, expect, it } from 'vitest'

const screens = import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>

describe('type scale', () => {
  it('uses only the seven sizes named in index.css', () => {
    expect(Object.keys(screens).length).toBeGreaterThan(10)
    const strays = Object.entries(screens).flatMap(([file, source]) =>
      (source.match(/\btext-(?:\[(?:length:)?[\d.]+[a-z]+\]|[4-9]xl\b)|\bfontSize\b/g) ?? []).map(
        (size) => `${file}: ${size}`
      )
    )
    expect(strays).toEqual([])
  })
})
