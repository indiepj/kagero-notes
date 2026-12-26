// @vitest-environment node
/// <reference types="vite/client" />
// @ts-expect-error The types of Node are not installed: functions run on Workers
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it, vi } from 'vitest'
import schema from '../../../migrations/0001_usage.sql?raw'
import { createAuthApp, type Env } from '../[[route]]'
import { sealCookiePayload } from '../cookieCrypto'
import { countUsage } from '../usage'

/** As much of D1 as countUsage needs, on a real SQLite */
function createDb() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(schema)
  const db = {
    prepare: (sql: string) => ({ bind: (...values: string[]) => ({ sql, values }) }),
    batch: async (all: { sql: string; values: string[] }[]) => {
      for (const { sql, values } of all) sqlite.prepare(sql).run(...values)
    }
  } as unknown as D1Database
  const rows = (): string[] =>
    sqlite
      .prepare('SELECT * FROM usage ORDER BY day, name')
      .all()
      .map((row: object) => Object.values(row).join(' '))
  return { db, rows }
}

describe('countUsage', () => {
  it('adds up by days in Japan and keeps nothing but totals', async () => {
    const { db, rows } = createDb()
    const night = Date.parse('2026-12-30T23:59:00+09:00')
    await countUsage(db, 'launch day month new', false, night)
    await countUsage(db, 'launch day', true, night)
    await countUsage(db, 'launch', true, night + 2 * 60 * 1000)
    expect(rows()).toEqual([
      '2026-12-30 devices 2',
      '2026-12-30 devices_drive 1',
      '2026-12-30 devices_month 1',
      '2026-12-30 devices_new 1',
      '2026-12-30 launches 2',
      '2026-12-31 launches 1'
    ])
  })

  it('takes no other words, so nothing sent from outside can be stored', async () => {
    const { db, rows } = createDb()
    await countUsage(db, "devices constructor x'); DROP TABLE usage;--", true)
    await countUsage(db, undefined, true)
    await countUsage(undefined, 'launch', true)
    expect(rows()).toEqual([])
  })

  it('answers the same whether it is counted, not counted, or fails to be', async () => {
    const secret = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)))
    const env: Env = {
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
      COOKIE_ENCRYPTION_KEY: secret,
      APP_ORIGIN: 'https://kagero.example.com'
    }
    const cookie = await sealCookiePayload(
      'kg_rt',
      { refresh_token: 'rt', exp: Date.now() + 1000 },
      secret
    )
    const ask = async (USAGE_DB?: D1Database) => {
      const waiting: Promise<unknown>[] = []
      const res = await createAuthApp().request(
        'https://kagero.example.com/api/auth/status',
        { headers: { Cookie: `kg_rt=${cookie}`, 'X-Kagero-Usage': 'launch day' } },
        { ...env, USAGE_DB },
        {
          waitUntil: (p: Promise<unknown>) => waiting.push(p),
          passThroughOnException: vi.fn()
        } as never
      )
      await Promise.all(waiting)
      return await res.json()
    }
    const { db, rows } = createDb()
    expect(await ask(db)).toEqual({ connected: true })
    expect(rows().map((row) => row.slice(11))).toEqual([
      'devices 1',
      'devices_drive 1',
      'launches 1'
    ])
    expect(await ask()).toEqual({ connected: true })
    const broken = {
      prepare: () => ({ bind: () => ({}) }),
      batch: async () => Promise.reject(new Error('down'))
    }
    expect(await ask(broken as unknown as D1Database)).toEqual({ connected: true })
  })
})
