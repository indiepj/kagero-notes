import { describe, expect, it } from 'vitest'
import page from '../../../index.html?raw'

const screens = import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>

describe('what the browser would send elsewhere by itself', () => {
  it('checks the spelling of nothing that is typed', () => {
    const typed = Object.entries(screens).flatMap(([file, source]) =>
      [...source.matchAll(/<(input|textarea)\b(?:=>|[^>])*?\/>/g)]
        .map(([tag]) => tag)
        .filter((tag) => !/type="(password|checkbox|radio|file|range)"/.test(tag))
        .map((tag) => ({ file, tag }))
    )
    expect(typed.length).toBeGreaterThan(8)
    for (const { file, tag } of typed) {
      expect([file, tag.includes('spellCheck={false}') || tag]).toEqual([file, true])
    }
  })

  it('does not offer to translate the page', () => {
    expect(page).toContain('translate="no"')
    expect(page).toContain('<meta name="google" content="notranslate" />')
  })
})
