import { execFileSync } from 'node:child_process'

/** What goes into the app. A change to anything else, such as the README, is no new version */
const APP_FILES = [
  'src',
  'public',
  'index.html',
  'vite.config.ts',
  'scripts/licensesPlugin.ts',
  'package.json',
  'pnpm-lock.yaml'
]

/**
 * The day (in Japan) and the commit in which the app last changed. The commit as it was made, not
 * the time of the build: the same code must give the same files, or everyone would be told of an
 * update that changes nothing.
 */
export function appVersion(): { date: string; commit: string } {
  try {
    const line = execFileSync('git', ['log', '-1', '--format=%H %cI', '--', ...APP_FILES], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim()
    const [commit = '', time = ''] = line.split(' ')
    if (!commit) return { date: '', commit: '' }
    const date = new Intl.DateTimeFormat('sv', { timeZone: 'Asia/Tokyo' }).format(new Date(time))
    return { date: date.replaceAll('-', '.'), commit }
  } catch {
    // Built from a download without its history: the settings show no version
    return { date: '', commit: '' }
  }
}
