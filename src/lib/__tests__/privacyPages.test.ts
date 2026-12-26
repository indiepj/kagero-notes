import { describe, expect, it } from 'vitest'
import server from '../../../functions/api/[[route]].ts?raw'
import usage from '../../../functions/api/usage.ts?raw'
import ja from '../../../public/privacy.html?raw'
import en from '../../../public/privacy-en.html?raw'

describe('privacy policy', () => {
  it('has the same parts and links in both languages', () => {
    for (const part of [/<h2>/g, /<li>/g, /<p[ >]/g]) {
      expect(en.match(part)?.length).toBe(ja.match(part)?.length)
    }
    const links = (page: string) =>
      [...page.matchAll(/href="(https:[^"]+)"/g)].map((m) => m[1]).sort()
    expect(links(en)).toEqual(links(ja))
  })

  it('still says what the server does: change both pages when one of these changes', () => {
    expect(server.match(/_COOKIE_NAME = /g)).toHaveLength(2)
    expect(server).toContain('60 * 60 * 24 * 180 // 180 days')
    expect(server).toContain('60 * 10 // 10 minutes')
    expect(server).toContain("DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'")
    expect(usage.match(/'(launches|devices\w*)'/g)).toHaveLength(5)
    expect(usage).not.toMatch(/CF-|headers|\.cf\b/)
    expect(ja).toContain('最長180日間')
    expect(en).toContain('up to 180 days')
  })
})
