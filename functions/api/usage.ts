/** What the browser may say in X-Kagero-Usage, and the total each word adds to */
const TOTALS = {
  launch: 'launches',
  day: 'devices',
  month: 'devices_month',
  new: 'devices_new'
} as const

const japanDay = (now: number) => new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)

/**
 * Adds one to today's totals. No identifier, address or time is stored, so there is nothing to
 * tell one device from another by. Production alone has the database; elsewhere nothing is counted.
 */
export async function countUsage(
  db: D1Database | undefined,
  header: string | undefined,
  connected: boolean,
  now = Date.now()
): Promise<void> {
  if (!db || !header) return
  const said = new Set(header.split(' '))
  const names: string[] = Object.entries(TOTALS)
    .filter(([word]) => said.has(word))
    .map(([, total]) => total)
  if (said.has('day') && connected) names.push('devices_drive')
  if (names.length === 0) return

  const add = db.prepare(
    'INSERT INTO usage (day, name, count) VALUES (?1, ?2, 1) ON CONFLICT (day, name) DO UPDATE SET count = count + 1'
  )
  await db.batch(names.map((name) => add.bind(japanDay(now), name)))
}
