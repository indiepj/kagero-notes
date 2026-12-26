import type { DecryptedNote } from '@/lib/decryptedNote'
import { buildZipArchive, type ZipEntryInput } from './zipWriter'

function sanitizeFilename(title: string): string {
  const withoutControl = Array.from(title.trim())
    .map((ch) => (ch.charCodeAt(0) < 0x20 ? '_' : ch))
    .join('')
  const cleaned = withoutControl
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '-')
    .slice(0, 60)
  return cleaned || 'untitled'
}

function formatDatePrefix(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '0000-00-00'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * Layer 4 Escape Hatch: builds a plaintext Markdown ZIP archive of all notes
 * so user data is never locked inside Kagero.
 */
export function buildPlaintextMarkdownZip(
  notes: DecryptedNote[],
  exportedAt = new Date()
): Uint8Array<ArrayBuffer> {
  const usedNames = new Set<string>()
  const entries: ZipEntryInput[] = []

  entries.push({
    filename: 'README.txt',
    content: [
      'Kagero - Plaintext Markdown Export',
      `Exported at: ${exportedAt.toISOString()}`,
      `Total notes: ${notes.length}`,
      '',
      'WARNING: These files are NOT encrypted. Store them securely or delete them after use.'
    ].join('\n')
  })

  for (const note of notes) {
    const folder = note.deleted_at ? 'trash/' : 'notes/'
    const datePrefix = formatDatePrefix(note.created_at)
    const slug = sanitizeFilename(note.title)
    let filename = `${folder}${datePrefix}_${slug}_${note.id.slice(0, 8)}.md`

    let counter = 2
    while (usedNames.has(filename)) {
      filename = `${folder}${datePrefix}_${slug}_${note.id.slice(0, 8)}_${counter++}.md`
    }
    usedNames.add(filename)

    const frontmatter = [
      '---',
      `id: ${note.id}`,
      `title: ${JSON.stringify(note.title)}`,
      `created_at: ${note.created_at}`,
      `updated_at: ${note.updated_at}`,
      note.pinned ? 'pinned: true' : null,
      note.deleted_at ? `deleted_at: ${note.deleted_at}` : null,
      '---',
      '',
      note.content,
      ''
    ]
      .filter((line) => line !== null)
      .join('\n')

    entries.push({
      filename,
      content: frontmatter
    })
  }

  return buildZipArchive(entries, exportedAt)
}

export function triggerFileDownload(data: BlobPart, filename: string, mimeType: string): void {
  const blob = new Blob([data], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
