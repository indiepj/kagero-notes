import { describe, expect, it } from 'vitest'
import {
  incrementMarkdownCounter,
  renderMarkdown,
  renderReadView,
  toggleMarkdownCheckbox
} from '../markdown'
import { generateSecurePassword } from '../utils'

describe('markdown rendering and interactions', () => {
  it('strips dangerous XSS payloads and javascript: URLs', () => {
    const malicious = [
      '<script>alert(1)</script>',
      '<img src=x onerror="alert(2)">',
      '[click me](javascript:alert(3))',
      'Safe **bold** and `inline-code`'
    ].join('\n\n')

    const html = renderMarkdown(malicious)
    const container = document.createElement('div')
    container.innerHTML = html

    expect(container.querySelectorAll('script')).toHaveLength(0)
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(container.querySelectorAll('a')).toHaveLength(0)
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<code>inline-code</code>')
  })

  it('adds rel="noopener noreferrer" and target="_blank" to external links', () => {
    const html = renderMarkdown('[Example](https://example.com)')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('toggles task list checkboxes by index', () => {
    const src = '- [ ] First\n- [x] Second\n  - [ ] Nested'
    expect(toggleMarkdownCheckbox(src, 0)).toBe('- [x] First\n- [x] Second\n  - [ ] Nested')
    expect(toggleMarkdownCheckbox(src, 1)).toBe('- [ ] First\n- [ ] Second\n  - [ ] Nested')
    expect(toggleMarkdownCheckbox(src, 2)).toBe('- [ ] First\n- [x] Second\n  - [x] Nested')
  })

  it('increments Count: N and wraps (N/M) counters', () => {
    const src = 'Count: 5 and Progress (9/10) and Done (10/10)'
    expect(incrementMarkdownCounter(src, 0)).toBe('Count: 6 and Progress (9/10) and Done (10/10)')
    expect(incrementMarkdownCounter(src, 1)).toBe('Count: 5 and Progress (10/10) and Done (10/10)')
    expect(incrementMarkdownCounter(src, 2)).toBe('Count: 5 and Progress (9/10) and Done (0/10)')
  })

  it('P2-1: ignores checkboxes inside fenced code blocks and supports ordered task lists', () => {
    const src = [
      '```md',
      '- [ ] Fake inside fence',
      '```',
      '',
      '- [ ] Real unordered',
      '1. [ ] Real ordered'
    ].join('\n')

    expect(toggleMarkdownCheckbox(src, 0)).toBe(
      [
        '```md',
        '- [ ] Fake inside fence',
        '```',
        '',
        '- [x] Real unordered',
        '1. [ ] Real ordered'
      ].join('\n')
    )

    expect(toggleMarkdownCheckbox(src, 1)).toBe(
      [
        '```md',
        '- [ ] Fake inside fence',
        '```',
        '',
        '- [ ] Real unordered',
        '1. [x] Real ordered'
      ].join('\n')
    )
  })

  it('P2-1: ignores counters inside fenced code blocks and inline code spans', () => {
    const src = [
      '```txt',
      'Count: 99 and (1/9)',
      '```',
      '',
      'Example `Count: 1` and `(2/5)` then real Count: 2 and (1/3)'
    ].join('\n')

    expect(incrementMarkdownCounter(src, 0)).toBe(
      [
        '```txt',
        'Count: 99 and (1/9)',
        '```',
        '',
        'Example `Count: 1` and `(2/5)` then real Count: 3 and (1/3)'
      ].join('\n')
    )

    expect(incrementMarkdownCounter(src, 1)).toBe(
      [
        '```txt',
        'Count: 99 and (1/9)',
        '```',
        '',
        'Example `Count: 1` and `(2/5)` then real Count: 2 and (2/3)'
      ].join('\n')
    )
  })

  it('R-12: increments the exact counter in 2nd table column and skips counters inside link URLs', () => {
    const tableSrc = ['| Col A | Col B |', '| --- | --- |', '| Count: 1 | Count: 5 |'].join('\n')
    expect(incrementMarkdownCounter(tableSrc, 1)).toBe(
      ['| Col A | Col B |', '| --- | --- |', '| Count: 1 | Count: 6 |'].join('\n')
    )

    const sameCellSrc = ['| Col A | Col B |', '| --- | --- |', '| Count: 1 | Count: 1 |'].join('\n')
    expect(incrementMarkdownCounter(sameCellSrc, 1)).toBe(
      ['| Col A | Col B |', '| --- | --- |', '| Count: 1 | Count: 2 |'].join('\n')
    )

    const linkSrc = '[x](https://a/(1/2)) Count: 1'
    expect(incrementMarkdownCounter(linkSrc, 0)).toBe('[x](https://a/(1/2)) Count: 2')

    const autolinkSrc = '<https://a/(1/2)> Count: 1'
    expect(incrementMarkdownCounter(autolinkSrc, 0)).toBe('<https://a/(1/2)> Count: 2')
  })
})

describe('generateSecurePassword', () => {
  it('guarantees coverage of all enabled character pools and exact length', () => {
    const pw = generateSecurePassword({
      length: 24,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true
    })

    expect(pw).toHaveLength(24)
    expect(pw).toMatch(/[A-Z]/)
    expect(pw).toMatch(/[a-z]/)
    expect(pw).toMatch(/[0-9]/)
    expect(pw).toMatch(/[!@#$%^&*\-_=+]/)
  })
})

describe('renderReadView', () => {
  it('keeps every value out of the markup and names it after its label', () => {
    const { html, secrets } = renderReadView(
      '- **ID**: `me@example.com`\n- 合言葉は `inu`\n- `raw`\n\n家は `1234` で、裏は `5678`。\nPIN: `<b>9</b>`'
    )
    expect(secrets).toEqual([
      { value: 'me@example.com', label: 'ID' },
      { value: 'inu', label: '合言葉' },
      { value: 'raw', label: '' },
      { value: '1234', label: '' },
      { value: '5678', label: '' },
      { value: '<b>9</b>', label: 'PIN' }
    ])
    for (const { value } of secrets) expect(html).not.toContain(value)
    expect(html.match(/secret-wide/g)).toHaveLength(4)
    // The words stay as typed, bullet and colon included, with the frame beside them
    expect(html).toContain(
      '<li><span class="secret-line"><span><strong>ID</strong>: </span><span class="secret'
    )
    expect(html).toContain('<span class="secret-line"><span>合言葉は </span>')
  })

  it('hides values in checklists, tables, headings and quotes too', () => {
    const source =
      '- [ ] 鍵 `aa11`\n- [x] `bb22` を渡す\n\n| 場所 | 番号 |\n|---|---|\n| 居間 | `cc33` |\n\n## 金庫 `dd44`\n\n> `ee55`'
    const { html, secrets } = renderReadView(source)
    expect(secrets.map((s) => s.value)).toEqual(['aa11', 'bb22', 'cc33', 'dd44', 'ee55'])
    for (const { value } of secrets) expect(html).not.toContain(value)
    expect(html.match(/type="checkbox"/g)).toHaveLength(2)
    expect(html).toContain('鍵をコピー')
  })

  it('leaves no empty line after a full-width frame', () => {
    const { html } = renderReadView('tanaka-home\n`x`\n裏面')
    expect(html).toMatch(/<br>\s*<span class="secret/)
    expect(html).not.toMatch(/<\/span><br>/)

    // The same inside one list item, as when a line is typed right under a login
    const item = renderReadView('- **ID**: `a`\n- **Pass**: `b`\nmemo: `c`\nend').html
    expect(item.match(/class="secret-line"/g)).toHaveLength(3)
    expect(item).not.toContain('<br>')
  })

  it('cannot be given buttons or labels by the note itself', () => {
    const { html, secrets } = renderReadView('<button class="secret-copy">x</button>\n"><img>: `v`')
    // Looked at as elements: inside an attribute, "<img>" is only text
    const page = new DOMParser().parseFromString(html, 'text/html')
    expect(page.querySelector('img')).toBeNull()
    expect([...page.querySelectorAll('button')].map((b) => b.textContent)).not.toContain('x')
    expect(page.querySelectorAll('button')).toHaveLength(2)
    expect(secrets).toHaveLength(1)
  })
})
