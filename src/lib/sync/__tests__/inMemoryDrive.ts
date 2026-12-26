import { sha256Hex } from '@/lib/crypto'
import type { DriveFileMeta, DriveRevisionMeta, GoogleDriveClient } from '../driveClient'

/** The app data folder of Google Drive, with checksums and revisions, kept in memory */
export class InMemoryMockDrive implements GoogleDriveClient {
  private files = new Map<
    string,
    {
      meta: DriveFileMeta
      content: string
      revisions: { meta: DriveRevisionMeta; content: string }[]
    }
  >()
  private idSeq = 1

  downloadCalls = 0
  uploadCalls = 0

  private async checksum(content: string): Promise<string> {
    return (await sha256Hex(content)).slice(0, 32)
  }

  async listAppDataFiles(): Promise<DriveFileMeta[]> {
    return Array.from(this.files.values()).map((entry) => ({ ...entry.meta }))
  }

  async downloadFile(fileId: string): Promise<string> {
    this.downloadCalls++
    const entry = this.files.get(fileId)
    if (!entry) throw new Error(`File not found: ${fileId}`)
    return entry.content
  }

  async createFile(name: string, content: string): Promise<DriveFileMeta> {
    this.uploadCalls++
    const id = `drive-file-${this.idSeq++}`
    const modifiedTime = new Date().toISOString()
    const md5Checksum = await this.checksum(content)
    const meta: DriveFileMeta = { id, name, modifiedTime, md5Checksum }
    this.files.set(id, {
      meta,
      content,
      revisions: [{ meta: { id: 'rev-1', modifiedTime }, content }]
    })
    return { ...meta }
  }

  async updateFile(fileId: string, content: string): Promise<DriveFileMeta> {
    this.uploadCalls++
    const entry = this.files.get(fileId)
    if (!entry) throw new Error(`File not found: ${fileId}`)
    const modifiedTime = new Date().toISOString()
    const md5Checksum = await this.checksum(content)
    entry.meta = { ...entry.meta, modifiedTime, md5Checksum }
    entry.content = content
    entry.revisions.push({
      meta: { id: `rev-${entry.revisions.length + 1}`, modifiedTime },
      content
    })
    return { ...entry.meta }
  }

  async deleteFile(fileId: string): Promise<void> {
    this.files.delete(fileId)
  }

  async listRevisions(fileId: string): Promise<DriveRevisionMeta[]> {
    const entry = this.files.get(fileId)
    if (!entry) return []
    return [...entry.revisions].reverse().map((r) => ({ ...r.meta }))
  }

  async downloadRevision(fileId: string, revisionId: string): Promise<string> {
    const entry = this.files.get(fileId)
    const rev = entry?.revisions.find((r) => r.meta.id === revisionId)
    if (!rev) throw new Error('Revision not found')
    return rev.content
  }
}
