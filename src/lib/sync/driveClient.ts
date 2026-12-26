import { t } from '@/i18n'
import { getValidGoogleAccessToken } from './authClient'

export interface DriveFileMeta {
  id: string
  name: string
  modifiedTime: string
  md5Checksum?: string
}

export interface DriveRevisionMeta {
  id: string
  modifiedTime: string
  size?: string
}

export interface DriveUserInfo {
  emailAddress: string
}

export interface GoogleDriveClient {
  listAppDataFiles(): Promise<DriveFileMeta[]>
  downloadFile(fileId: string): Promise<string>
  createFile(name: string, content: string): Promise<DriveFileMeta>
  updateFile(fileId: string, content: string): Promise<DriveFileMeta>
  deleteFile(fileId: string): Promise<void>
  listRevisions(fileId: string): Promise<DriveRevisionMeta[]>
  downloadRevision(fileId: string, revisionId: string): Promise<string>
  getUserInfo?(): Promise<DriveUserInfo | null>
}

const REQUEST_TIMEOUT_MS = 20_000

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(t('Google Driveから返事がありませんでした。もう一度お試しください。'))
    }
    throw err
  } finally {
    globalThis.clearTimeout(timer)
  }
}

export function createHttpDriveClient(
  getToken: (forceRefresh?: boolean) => Promise<string> = getValidGoogleAccessToken
): GoogleDriveClient {
  const authedFetch = async (
    url: string,
    init: RequestInit = {},
    acceptStatus?: number
  ): Promise<Response> => {
    const attempt = async (forceRefresh: boolean) => {
      const token = await getToken(forceRefresh)
      const headers = new Headers(init.headers)
      headers.set('Authorization', `Bearer ${token}`)
      return await fetchWithTimeout(url, { ...init, headers })
    }

    let res = await attempt(false)
    if (res.status === 401) {
      // Retry once with freshly refreshed access token
      res = await attempt(true)
    }

    if (!res.ok && res.status !== acceptStatus) {
      throw new Error(t('Google Driveがエラーを返しました（{0}）。', res.status))
    }
    return res
  }

  return {
    async listAppDataFiles(): Promise<DriveFileMeta[]> {
      const allFiles: DriveFileMeta[] = []
      let pageToken: string | undefined

      do {
        const params = new URLSearchParams({
          spaces: 'appDataFolder',
          pageSize: '1000',
          q: 'trashed = false',
          fields: 'nextPageToken,files(id,name,modifiedTime,md5Checksum)'
        })
        if (pageToken) params.set('pageToken', pageToken)

        const res = await authedFetch(
          `https://www.googleapis.com/drive/v3/files?${params.toString()}`
        )
        const data = (await res.json()) as {
          files?: DriveFileMeta[]
          nextPageToken?: string
        }
        if (data.files) {
          allFiles.push(...data.files)
        }
        pageToken = data.nextPageToken
      } while (pageToken)

      return allFiles
    },

    async downloadFile(fileId: string): Promise<string> {
      const res = await authedFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
      )
      return await res.text()
    },

    async createFile(name: string, content: string): Promise<DriveFileMeta> {
      const metadata = {
        name,
        parents: ['appDataFolder']
      }
      const form = new FormData()
      form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }))
      form.append('file', new Blob([content], { type: 'application/json' }))

      const res = await authedFetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,md5Checksum',
        {
          method: 'POST',
          body: form
        }
      )
      return (await res.json()) as DriveFileMeta
    },

    async updateFile(fileId: string, content: string): Promise<DriveFileMeta> {
      const res = await authedFetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,modifiedTime,md5Checksum`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: content
        }
      )
      return (await res.json()) as DriveFileMeta
    },

    async deleteFile(fileId: string): Promise<void> {
      // 404: already gone, which is what we want. Failing here would retry a queued delete forever.
      await authedFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
        { method: 'DELETE' },
        404
      )
    },

    async listRevisions(fileId: string): Promise<DriveRevisionMeta[]> {
      const res = await authedFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/revisions?fields=revisions(id,modifiedTime,size)`
      )
      const data = (await res.json()) as { revisions?: DriveRevisionMeta[] }
      return (data.revisions ?? []).sort(
        (a, b) => new Date(b.modifiedTime).getTime() - new Date(a.modifiedTime).getTime()
      )
    },

    async downloadRevision(fileId: string, revisionId: string): Promise<string> {
      const res = await authedFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}?alt=media`
      )
      return await res.text()
    },

    async getUserInfo(): Promise<DriveUserInfo | null> {
      const res = await authedFetch(
        'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)'
      )
      const data = (await res.json()) as {
        user?: { emailAddress?: string }
      }
      return data.user?.emailAddress ? { emailAddress: data.user.emailAddress } : null
    }
  }
}
