import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpDriveClient } from '../driveClient'

describe('createHttpDriveClient.getUserInfo', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetches authenticated only the user email from Google Drive about endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            emailAddress: 'alice@example.com',
            displayName: 'Alice' // must not be passed on, even if it is sent
          }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )
    vi.stubGlobal('fetch', fetchMock)

    const client = createHttpDriveClient(async () => 'access-token-123')
    const info = await client.getUserInfo?.()

    expect(info).toEqual({
      emailAddress: 'alice@example.com'
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
      expect.objectContaining({
        headers: expect.any(Headers)
      })
    )
    const sentHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Headers
    expect(sentHeaders.get('Authorization')).toBe('Bearer access-token-123')
  })

  it('treats deleting a file that is already gone as done, but still reports other failures', async () => {
    const client = createHttpDriveClient(async () => 'token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not found', { status: 404 })))
    await expect(client.deleteFile('gone')).resolves.toBeUndefined()
    // Only deletion is lenient: reading a missing file is still an error
    await expect(client.downloadFile('gone')).rejects.toThrow(/404/)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('busy', { status: 500 })))
    await expect(client.deleteFile('x')).rejects.toThrow(/500/)
  })

  it('returns null when user.emailAddress is absent', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ user: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const client = createHttpDriveClient(async () => 'access-token-123')
    expect(await client.getUserInfo?.()).toBeNull()
  })
})

/** Answers in turn, and keeps what was asked */
function stubDrive(...answers: (Response | Error | (() => Promise<Response>))[]) {
  const mock = vi.fn((_url: string, _init: RequestInit): Promise<Response> => {
    const next = answers.shift()
    if (!next) throw new Error('one request too many')
    if (typeof next === 'function') return next()
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  })
  vi.stubGlobal('fetch', mock)
  return {
    mock,
    url: (n: number) => new URL(mock.mock.calls[n]![0]),
    init: (n: number) => mock.mock.calls[n]![1]
  }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('createHttpDriveClient requests', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('asks only for the folder of the app, and follows the list to its last page', async () => {
    const file = (id: string) => ({ id, name: `${id}.json`, modifiedTime: '', md5Checksum: id })
    const drive = stubDrive(
      json({ files: [file('a')], nextPageToken: 'page 2' }),
      json({ nextPageToken: 'page 3' }),
      json({ files: [file('b')] })
    )
    const files = await createHttpDriveClient(async () => 't').listAppDataFiles()

    expect(files.map((f) => f.id)).toEqual(['a', 'b'])
    expect(drive.url(0).searchParams.get('spaces')).toBe('appDataFolder')
    expect(drive.url(0).searchParams.has('pageToken')).toBe(false)
    expect(drive.url(1).searchParams.get('pageToken')).toBe('page 2')
    expect(drive.url(2).searchParams.get('pageToken')).toBe('page 3')
  })

  it('creates a file inside the folder of the app, with its content untouched', async () => {
    const saved = { id: 'new', name: 'note_1.json', modifiedTime: '', md5Checksum: 'x' }
    const drive = stubDrive(json(saved))
    const content = '{"暗号文":"…"}'
    expect(await createHttpDriveClient(async () => 't').createFile('note_1.json', content)).toEqual(
      saved
    )

    expect(drive.init(0).method).toBe('POST')
    const form = drive.init(0).body as FormData
    expect(JSON.parse(await (form.get('metadata') as Blob).text())).toEqual({
      name: 'note_1.json',
      parents: ['appDataFolder']
    })
    expect(await (form.get('file') as Blob).text()).toBe(content)
  })

  it('updates a file in place', async () => {
    const drive = stubDrive(json({ id: 'a', name: 'n', modifiedTime: '', md5Checksum: 'y' }))
    const meta = await createHttpDriveClient(async () => 't').updateFile('a', 'body')
    expect(meta.md5Checksum).toBe('y')
    expect(drive.init(0).method).toBe('PATCH')
    expect(drive.init(0).body).toBe('body')
    expect(drive.url(0).pathname).toBe('/upload/drive/v3/files/a')
  })

  it('reads files and revisions, newest revision first', async () => {
    const drive = stubDrive(
      new Response('file text'),
      json({
        revisions: [
          { id: 'old', modifiedTime: '2026-12-01T00:00:00.000Z' },
          { id: 'new', modifiedTime: '2026-12-03T00:00:00.000Z' }
        ]
      }),
      json({}),
      new Response('revision text')
    )
    const client = createHttpDriveClient(async () => 't')
    expect(await client.downloadFile('a')).toBe('file text')
    expect((await client.listRevisions('a')).map((r) => r.id)).toEqual(['new', 'old'])
    expect(await client.listRevisions('a')).toEqual([])
    expect(await client.downloadRevision('a', 'old')).toBe('revision text')
    expect(drive.url(3).pathname).toBe('/drive/v3/files/a/revisions/old')
  })

  it('cannot be led to another address by an id', async () => {
    const drive = stubDrive(new Response(''))
    await createHttpDriveClient(async () => 't').downloadFile('../about?x=')
    expect(drive.url(0).pathname).toBe('/drive/v3/files/..%2Fabout%3Fx%3D')
  })

  it('gets a new token once when the old one is refused, and then gives up', async () => {
    const getToken = vi.fn(async (fresh?: boolean) => (fresh ? 'new' : 'old'))
    const drive = stubDrive(json({}, 401), new Response('ok'), json({}, 401), json({}, 401))
    const client = createHttpDriveClient(getToken)

    expect(await client.downloadFile('a')).toBe('ok')
    const sent = (n: number) => (drive.init(n).headers as Headers).get('Authorization')
    expect([sent(0), sent(1)]).toEqual(['Bearer old', 'Bearer new'])

    await expect(client.downloadFile('a')).rejects.toThrow(/401/)
    expect(drive.mock).toHaveBeenCalledTimes(4)
  })

  it('stops waiting after 20 seconds, and says so', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError'))
            )
          })
      )
    )
    const answer = createHttpDriveClient(async () => 't').downloadFile('a')
    const failed = expect(answer).rejects.toThrow('Google Driveから返事がありませんでした')
    await vi.advanceTimersByTimeAsync(20_000)
    await failed
  })

  it('passes on a broken connection', async () => {
    stubDrive(new TypeError('Failed to fetch'))
    await expect(createHttpDriveClient(async () => 't').downloadFile('a')).rejects.toThrow(
      'Failed to fetch'
    )
  })
})
