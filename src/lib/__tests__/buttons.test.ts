import { describe, expect, it } from 'vitest'

const screens = import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>

describe('buttons', () => {
  it('take their size and look from index.css, not from the screen they are on', () => {
    const own = /(?:^|\s)(?:min-h|h|px|py|p|text|font|rounded|border|bg)-(?!balance)\S+/
    const strays = Object.entries(screens).flatMap(([file, source]) =>
      [...source.matchAll(/(['"])([^'"\n]*\bkagero-btn-[^'"\n]*)\1/g)]
        .filter(([, , classes]) => own.test(classes))
        .map(([, , classes]) => `${file}: ${classes}`)
    )
    expect(strays).toEqual([])
  })
})
