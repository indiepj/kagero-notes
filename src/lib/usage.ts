/**
 * Counting how many devices use Kagero, without telling them apart: the browser remembers the day
 * it was last counted, and says only whether this is its first time today, this month or ever.
 * See docs/usage_design.md.
 */
const CHOICE = 'kagero_usage'
const LAST_DAY = 'kagero_usage_day'

/** Where the law asks for consent before such a date may be kept. Britain and Japan do not */
const CONSENT_FIRST =
  /^(Europe\/(?!London$)|Arctic\/|Atlantic\/(Azores|Canary|Faroe|Faeroe|Madeira|Reykjavik)$|Asia\/(Nicosia|Famagusta)$)/

function onByDefault(): boolean {
  if ((navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl) return false
  return !CONSENT_FIRST.test(Intl.DateTimeFormat().resolvedOptions().timeZone ?? '')
}

export function isUsageCounted(): boolean {
  try {
    const choice = localStorage.getItem(CHOICE)
    return choice ? choice === 'on' : onByDefault()
  } catch {
    return false
  }
}

export function setUsageCounted(on: boolean): void {
  try {
    localStorage.setItem(CHOICE, on ? 'on' : 'off')
    if (!on) localStorage.removeItem(LAST_DAY)
  } catch {
    // Without storage nothing is counted in the first place
  }
}

/** For the reset of this device. The choice itself stays, like the language */
export function forgetUsage(): void {
  try {
    localStorage.removeItem(LAST_DAY)
  } catch {
    // Nothing was stored
  }
}

/** The server adds up by days in Japan, so the first time today must mean the same day here */
const japanDay = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)

/** What to send, and what to call once it has arrived. Null when nothing is to be counted */
export function usageMark(): { header: string; counted: () => void } | null {
  if (!isUsageCounted()) return null
  const today = japanDay()
  const last = localStorage.getItem(LAST_DAY)
  const words = ['launch']
  if (last !== today) words.push('day')
  if (last?.slice(0, 7) !== today.slice(0, 7)) words.push('month')
  if (!last) words.push('new')
  return {
    header: words.join(' '),
    counted: () => {
      try {
        localStorage.setItem(LAST_DAY, today)
      } catch {
        // Counted again next time
      }
    }
  }
}

/** An app left open for days is never launched again, so coming back to it counts once a day */
export function isUncountedToday(): boolean {
  return usageMark()?.header.includes('day') ?? false
}
