import { useSyncExternalStore } from 'react'
import { en } from './en'

/**
 * Japanese is the source: the text in the code is the key, and also what a Japanese reader sees.
 * English lives in en.ts. A text without English does not compile.
 */
export type TextKey = keyof typeof en
export type Language = 'ja' | 'en'
/** 'auto' follows the device */
export type LanguageChoice = Language | 'auto'

const STORAGE_KEY = 'kagero-language'

function deviceLanguage(): Language {
  for (const tag of navigator.languages ?? [navigator.language]) {
    if (/^ja\b/i.test(tag)) return 'ja'
    if (/^en\b/i.test(tag)) return 'en'
  }
  // Anyone else is more likely to read English than Japanese
  return 'en'
}

function storedChoice(): LanguageChoice {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === 'ja' || stored === 'en' ? stored : 'auto'
  } catch {
    return 'auto'
  }
}

let choice = storedChoice()
let language = choice === 'auto' ? deviceLanguage() : choice
const listeners = new Set<() => void>()

function apply(next: LanguageChoice) {
  choice = next
  language = next === 'auto' ? deviceLanguage() : next
  document.documentElement.lang = language
  for (const listener of listeners) listener()
}

document.documentElement.lang = language
window.addEventListener('languagechange', () => apply(choice))
// Another tab changed it
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY || e.key === null) apply(storedChoice())
})

export function setLanguage(next: LanguageChoice) {
  try {
    if (next === 'auto') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Without storage the choice lasts until the page is closed
  }
  apply(next)
}

export const getLanguage = (): Language => language
const getChoice = (): LanguageChoice => choice

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Draws the component again when the language changes. App uses it, and so draws every screen */
export const useLanguage = (): Language => useSyncExternalStore(subscribe, getLanguage)
export const useLanguageChoice = (): LanguageChoice => useSyncExternalStore(subscribe, getChoice)

/** For dates. English keeps the order of the reader's own country */
export function dateLocale(): string {
  if (language === 'ja') return 'ja-JP'
  return navigator.languages?.find((tag) => /^en-/i.test(tag)) ?? 'en-US'
}

/**
 * The text in the language in use. {0} stands for the first value, and in English
 * {0|note|notes} for the value with the word that goes with it: "1 note", "3 notes".
 * What follows ‖ in a key only tells two uses of the same Japanese apart, and is never shown.
 */
export function t(key: TextKey, ...values: (string | number | null | undefined)[]): string {
  const text: string = language === 'ja' ? key.split('‖')[0] : en[key]
  return text.replace(/\{(\d)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, index, one, many) => {
    const value = values[Number(index)] ?? ''
    if (one === undefined) return String(value)
    return `${value} ${Number(value) === 1 ? one : many}`
  })
}
