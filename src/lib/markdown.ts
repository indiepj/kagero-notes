import DOMPurify from 'dompurify'
import MarkdownIt from 'markdown-it'
// @ts-expect-error: no bundled types
import deflist from 'markdown-it-deflist'
// @ts-expect-error: no bundled types
import mark from 'markdown-it-mark'
// @ts-expect-error: no bundled types
import taskLists from 'markdown-it-task-lists'
import { getLanguage, type Language, t } from '@/i18n'

function counterPlugin(md: MarkdownIt) {
  md.core.ruler.after('inline', 'counter', (state) => {
    for (let i = 0; i < state.tokens.length; i++) {
      const token = state.tokens[i]
      if (token?.type !== 'inline') continue
      const children = token.children || []
      let linkDepth = 0

      for (let j = 0; j < children.length; j++) {
        const child = children[j]
        if (!child) continue
        if (child.type === 'link_open') {
          linkDepth++
          continue
        }
        if (child.type === 'link_close') {
          linkDepth = Math.max(0, linkDepth - 1)
          continue
        }
        if (linkDepth > 0 || child.type !== 'text') continue

        const text = child.content
        const regex = /(Count:\s*\d+|\(\d+\/\d+\))/g
        if (!regex.test(text)) continue

        const parts: typeof children = []
        let lastIndex = 0
        regex.lastIndex = 0

        for (const match of text.matchAll(regex)) {
          const matchIndex = match.index ?? 0
          if (matchIndex > lastIndex) {
            const textToken = new state.Token('text', '', 0)
            textToken.content = text.slice(lastIndex, matchIndex)
            parts.push(textToken)
          }

          const counter = match[1] || ''
          const htmlToken = new state.Token('html_inline', '', 0)
          htmlToken.content = `<span class="interactive-counter" data-counter="${md.utils.escapeHtml(counter)}">${md.utils.escapeHtml(counter)}</span>`
          parts.push(htmlToken)

          lastIndex = matchIndex + match[0].length
        }

        if (lastIndex < text.length) {
          const textToken = new state.Token('text', '', 0)
          textToken.content = text.slice(lastIndex)
          parts.push(textToken)
        }

        children.splice(j, 1, ...parts)
        j += parts.length - 1
      }
    }
  })
}

/** One backtick value of a note, shown as a frame that hides and copies it */
interface NoteSecret {
  value: string
  /** The words in front of it on its line, e.g. "Pass". Empty when there are none */
  label: string
}

interface ReadViewEnv {
  secrets?: NoteSecret[]
}

/**
 * Prepares backtick values for the read view. A line that ends in its only value ("Pass: `x`")
 * keeps its words as typed, with a frame beside them that fills the rest of the line. Any other
 * value gets a frame in the text.
 */
function secretsPlugin(md: MarkdownIt) {
  md.core.ruler.push('secrets', (state) => {
    if (!(state.env as ReadViewEnv).secrets) return
    for (let i = 0; i < state.tokens.length; i++) {
      const token = state.tokens[i]
      if (token?.type !== 'inline' || !token.children) continue

      const isBreak = (type: string) => type === 'softbreak' || type === 'hardbreak'
      const lines: (typeof token.children)[] = [[]]
      for (const child of token.children) {
        if (isBreak(child.type)) lines.push([])
        else lines.at(-1)?.push(child)
      }

      for (const line of lines) {
        const isTask = line.some((c) => c.type === 'html_inline' && c.content.includes('checkbox'))
        const code = line
          .filter((c) => c.content !== '</label>')
          .filter((c) => c.type !== 'text' || c.content.trim() !== '')
          .at(-1)
        if (code?.type !== 'code_inline') continue
        if (line.filter((c) => c.type === 'code_inline').length !== 1) continue

        const before = line.slice(0, line.indexOf(code))
        const label = before
          .map((c) => (c.type === 'text' ? c.content : ''))
          .join('')
          .replace(/[\s:：]+$/, '')
          .trim()
        code.meta = { wide: !isTask, label: label.replace(/は$/, '') }
        if (isTask || !before[0]) continue

        const html = (content: string, wide = false) => {
          const part = new state.Token('html_inline', '', 0)
          part.content = content
          if (wide) part.meta = { wide }
          return part
        }
        const at = token.children.indexOf(before[0])
        token.children.splice(
          at,
          before.length + 1,
          html('<span class="secret-line"><span>'),
          ...before,
          html('</span>'),
          code,
          html('</span>', true)
        )
      }

      // A line with a frame ends by itself; a line break after it would leave a gap
      token.children = token.children.filter(
        (child, at, all) =>
          !(isBreak(child.type) && (all[at - 1]?.meta as { wide?: boolean } | null)?.wide)
      )
    }
  })

  const defaultCodeInline = md.renderer.rules.code_inline
  md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
    const token = tokens[idx]!
    const secrets = (env as ReadViewEnv | undefined)?.secrets
    if (!secrets) {
      return defaultCodeInline
        ? defaultCodeInline(tokens, idx, options, env, self)
        : self.renderToken(tokens, idx, options)
    }
    const meta = token.meta as { wide?: boolean; label?: string } | null
    const label = meta?.label ?? ''
    const index = secrets.push({ value: token.content, label }) - 1
    const name = md.utils.escapeHtml(label || t('伏せた文字'))
    // The value itself stays out of the markup: it is put in only while the person looks at it
    return (
      `<span class="secret${meta?.wide ? ' secret-wide' : ''}" data-secret="${index}">` +
      `<button type="button" class="secret-copy" aria-label="${t('{0}をコピー', name)}">` +
      '<span class="secret-value"><span class="kagero-hidden"></span></span></button>' +
      `<button type="button" class="secret-look" aria-label="${t('{0}を{1}', name, t('見る'))}"></button></span>`
    )
  }
}

const md = new MarkdownIt({
  html: false,
  breaks: true,
  linkify: true,
  typographer: false
})

md.linkify.set({ fuzzyLink: false })
const defaultValidateLink = md.validateLink.bind(md)
md.validateLink = (url: string) => {
  const safeProtocols = /^https?:\/\//i
  if (!safeProtocols.test(url) && !url.startsWith('/') && !url.startsWith('#')) {
    return false
  }
  return defaultValidateLink(url)
}

// Open external links safely in a new tab
const defaultLinkOpen =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]!
  const href = token.attrGet('href') || ''
  if (/^https?:\/\//i.test(href)) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  }
  return defaultLinkOpen(tokens, idx, options, env, self)
}

// Not `labelAfter`: it replaces the item's text with its raw source, backticks and all
md.use(taskLists, { enabled: true, label: true })
  .use(deflist)
  .use(mark)
  .use(counterPlugin)
  .use(secretsPlugin)

const PURIFY_CONFIG = {
  ALLOWED_TAGS: [
    'p',
    'br',
    'strong',
    'em',
    'b',
    'i',
    'u',
    's',
    'del',
    'ins',
    'mark',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'dl',
    'dt',
    'dd',
    'a',
    'code',
    'pre',
    'blockquote',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'input',
    'label',
    'span',
    'div',
    'hr'
  ],
  ALLOWED_ATTR: [
    'href',
    'target',
    'rel',
    'class',
    'id',
    'type',
    'checked',
    'disabled',
    'data-counter'
  ],
  // DOMPurify checks every other attribute value against the pattern below as if it were a link,
  // and would drop type="checkbox" and target="_blank" (in browsers, not in the test DOM)
  ADD_URI_SAFE_ATTR: ['type', 'target', 'rel'],
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|\/|#)/i,
  RETURN_TRUSTED_TYPE: false as const
}

export function renderMarkdown(markdown: string): string {
  if (!markdown) return ''
  const rawHtml = md.render(markdown)
  return DOMPurify.sanitize(rawHtml, PURIFY_CONFIG)
}

/**
 * Like renderMarkdown, with every backtick value replaced by a frame that hides it. Its buttons
 * speak the language in use, which callers pass so that a change of it draws them again.
 */
export function renderReadView(
  markdown: string,
  _language: Language = getLanguage()
): { html: string; secrets: NoteSecret[] } {
  const secrets: NoteSecret[] = []
  if (!markdown) return { html: '', secrets }
  const rawHtml = md.render(markdown, { secrets })
  const html = DOMPurify.sanitize(rawHtml, {
    ...PURIFY_CONFIG,
    ALLOWED_TAGS: [...PURIFY_CONFIG.ALLOWED_TAGS, 'button']
  })
  return { html, secrets }
}

/**
 * Split source into lines while preserving each line's exact newline separator (`\n` or `\r\n`).
 */
function splitLinesPreservingNewlines(source: string): { lines: string[]; seps: string[] } {
  const parts = source.split(/(\r?\n)/)
  const lines: string[] = []
  const seps: string[] = []
  for (let i = 0; i < parts.length; i += 2) {
    lines.push(parts[i] ?? '')
    seps.push(parts[i + 1] ?? '')
  }
  return { lines, seps }
}

function joinLinesPreservingNewlines(lines: string[], seps: string[]): string {
  let out = ''
  for (let i = 0; i < lines.length; i++) {
    out += (lines[i] ?? '') + (seps[i] ?? '')
  }
  return out
}

/**
 * Toggle the N-th rendered Markdown task list checkbox (`- [ ]`, `* [ ]`, `1. [ ]`, etc.)
 * using markdown-it tokens & `token.map` line numbers so code blocks/inline code are never counted.
 */
export function toggleMarkdownCheckbox(source: string, index: number): string {
  if (index < 0) return source
  const tokens = md.parse(source, {})
  let current = 0

  for (const token of tokens) {
    if (token.type !== 'inline' || !token.map || !token.children) continue
    const hasCheckbox = token.children.some(
      (child) => child.type === 'html_inline' && child.content.includes('task-list-item-checkbox')
    )
    if (!hasCheckbox) continue

    if (current === index) {
      const lineIdx = token.map[0]
      const { lines, seps } = splitLinesPreservingNewlines(source)
      const targetLine = lines[lineIdx]
      if (targetLine === undefined) return source

      const updatedLine = targetLine.replace(
        /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/,
        (_full, prefix: string, state: string, suffix: string) =>
          `${prefix}${state !== ' ' ? ' ' : 'x'}${suffix}`
      )
      if (updatedLine === targetLine) return source
      lines[lineIdx] = updatedLine
      return joinLinesPreservingNewlines(lines, seps)
    }
    current++
  }

  return source
}

function computeNextCounterValue(tokenText: string): string {
  if (tokenText.startsWith('Count:')) {
    const numMatch = tokenText.match(/\d+/)
    const num = numMatch ? Number.parseInt(numMatch[0], 10) : 0
    return tokenText.replace(/\d+/, String(num + 1))
  }
  const nums = tokenText.match(/\d+/g)
  if (nums && nums.length >= 2) {
    const cur = Number.parseInt(nums[0]!, 10)
    const total = Number.parseInt(nums[1]!, 10)
    const next = cur + 1 > total ? 0 : cur + 1
    return `(${next}/${total})`
  }
  return tokenText
}

function advancePastCodeSpan(text: string, from: number): number {
  const start = text.indexOf('`', from)
  if (start === -1) return from
  let tickCount = 0
  while (start + tickCount < text.length && text[start + tickCount] === '`') {
    tickCount++
  }
  const delim = '`'.repeat(tickCount)
  let scan = text.indexOf(delim, start + tickCount)
  while (scan !== -1) {
    let run = 0
    while (scan + run < text.length && text[scan + run] === '`') run++
    if (run === tickCount) {
      return scan + tickCount
    }
    scan = text.indexOf(delim, scan + run)
  }
  return start + tickCount
}

function advancePastBalancedParens(text: string, openParenIdx: number): number {
  let depth = 0
  for (let i = openParenIdx; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (ch === '(') depth++
    else if (ch === ')') {
      depth--
      if (depth === 0) return i + 1
    }
  }
  return openParenIdx + 1
}

function extractInteractiveCounterText(htmlInline: string): string | null {
  if (!htmlInline.includes('class="interactive-counter"')) return null
  const match = htmlInline.match(/data-counter="([^"]+)"/)
  return match?.[1] ?? null
}

/**
 * Increment the N-th rendered interactive counter (`Count: N` or `(N/M)`) in raw source,
 * walking markdown-it's exact token stream (including table rows sharing a single `map`
 * and skipping code spans, link destinations, and autolinks) so source edits match rendering.
 */
export function incrementMarkdownCounter(source: string, index: number): string {
  if (index < 0) return source
  const tokens = md.parse(source, {})
  const { lines, seps } = splitLinesPreservingNewlines(source)

  // Group inline tokens by their effective source line range (table cells inherit tr_open.map)
  type InlineEntry = {
    map: [number, number]
    children: NonNullable<(typeof tokens)[number]['children']>
  }
  const inlineEntries: InlineEntry[] = []
  let activeTableRowMap: [number, number] | null = null

  for (const token of tokens) {
    if (token.type === 'tr_open' && token.map) {
      activeTableRowMap = [token.map[0], token.map[1]]
    } else if (token.type === 'tr_close') {
      activeTableRowMap = null
    } else if (token.type === 'inline' && token.children) {
      const effectiveMap = token.map ?? activeTableRowMap
      if (effectiveMap) {
        inlineEntries.push({
          map: [effectiveMap[0], effectiveMap[1]],
          children: token.children
        })
      }
    }
  }

  let current = 0
  let i = 0
  while (i < inlineEntries.length) {
    const [startLine, endLine] = inlineEntries[i]!.map
    const group: InlineEntry[] = [inlineEntries[i]!]
    let j = i + 1
    while (
      j < inlineEntries.length &&
      inlineEntries[j]!.map[0] === startLine &&
      inlineEntries[j]!.map[1] === endLine
    ) {
      group.push(inlineEntries[j]!)
      j++
    }
    i = j

    const blockText = joinLinesPreservingNewlines(
      lines.slice(startLine, endLine),
      seps.slice(startLine, endLine)
    )
    let cursor = 0

    for (const entry of group) {
      const linkStack: string[] = []

      for (const child of entry.children) {
        if (child.type === 'code_inline') {
          cursor = advancePastCodeSpan(blockText, cursor)
          continue
        }

        if (child.type === 'image') {
          const imgStart = blockText.indexOf('![', cursor)
          if (imgStart !== -1) {
            const closeBracket = blockText.indexOf(']', imgStart + 2)
            if (closeBracket !== -1) {
              cursor = closeBracket + 1
              if (blockText[cursor] === '(') {
                cursor = advancePastBalancedParens(blockText, cursor)
              }
            }
          }
          continue
        }

        if (child.type === 'link_open') {
          linkStack.push(child.markup)
          if (child.markup === 'autolink') {
            const lt = blockText.indexOf('<', cursor)
            const gt = lt !== -1 ? blockText.indexOf('>', lt + 1) : -1
            if (gt !== -1) cursor = gt + 1
          }
          continue
        }

        if (child.type === 'link_close') {
          const markup = linkStack.pop()
          if (markup === '') {
            const closeBracket = blockText.indexOf(']', cursor)
            if (closeBracket !== -1) {
              cursor = closeBracket + 1
              if (blockText[cursor] === '(') {
                cursor = advancePastBalancedParens(blockText, cursor)
              } else if (blockText[cursor] === '[') {
                const refEnd = blockText.indexOf(']', cursor + 1)
                if (refEnd !== -1) cursor = refEnd + 1
              }
            }
          }
          continue
        }

        if (child.type === 'text') {
          // Autolink text was already skipped via `<...>` above
          if (linkStack.at(-1) === 'autolink') continue
          const found = blockText.indexOf(child.content, cursor)
          if (found !== -1) {
            cursor = found + child.content.length
          }
          continue
        }

        if (child.type === 'html_inline') {
          const counterText = extractInteractiveCounterText(child.content)
          if (counterText !== null) {
            const found = blockText.indexOf(counterText, cursor)
            if (found === -1) {
              if (current === index) return source
              current++
              continue
            }
            if (current === index) {
              const replacement = computeNextCounterValue(counterText)
              const updatedBlock =
                blockText.slice(0, found) +
                replacement +
                blockText.slice(found + counterText.length)
              const before = joinLinesPreservingNewlines(
                lines.slice(0, startLine),
                seps.slice(0, startLine)
              )
              const after = joinLinesPreservingNewlines(lines.slice(endLine), seps.slice(endLine))
              return before + updatedBlock + after
            }
            cursor = found + counterText.length
            current++
          }
        }
      }
    }
  }

  return source
}
