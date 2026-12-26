import { useSyncExternalStore } from 'react'

/** Chrome, Edge and other Chromium browsers only. Elsewhere there is nothing a button could do */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const KEY = 'kagero_install'
const DAYS_SHOWN = 3
const NEVER = 'never'

let offered: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const change = (next: InstallPromptEvent | null) => {
  offered = next
  for (const listener of listeners) listener()
}

/** Before the app is drawn: the browser says it only once, and early */
export function listenForInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Without this Chrome on Android puts up a bar of its own, whenever it likes
    event.preventDefault()
    change(event as InstallPromptEvent)
  })
  window.addEventListener('appinstalled', () => change(null))
}

/** Whether pressing a button could install Kagero now. False once it is installed */
export function useCanInstall(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => offered !== null
  )
}

/** Asks the browser. It allows that once for each time it offers, whatever the answer */
export async function install(): Promise<void> {
  const event = offered
  if (!event) return
  change(null)
  stopSuggesting()
  await event.prompt()
}

function daysShown(): string[] {
  try {
    return localStorage.getItem(KEY)?.split(' ') ?? []
  } catch {
    // Where it cannot be remembered, someone who said no would be asked every time
    return [NEVER]
  }
}

const dayOf = (date: Date) => date.toLocaleDateString('sv')

/**
 * Not on the day Kagero is first used, and only on three days in all, whether it is answered or
 * not. The settings always have it.
 */
export function maySuggestInstall(firstNoteAt: string | undefined): boolean {
  if (!firstNoteAt || dayOf(new Date(firstNoteAt)) === dayOf(new Date())) return false
  const days = daysShown()
  if (days.includes(NEVER)) return false
  return days.includes(dayOf(new Date())) || days.length < DAYS_SHOWN
}

export function rememberSuggested(): void {
  const days = daysShown()
  const today = dayOf(new Date())
  if (!days.includes(NEVER) && !days.includes(today)) store([...days, today].join(' '))
}

export const stopSuggesting = () => store(NEVER)

function store(value: string): void {
  try {
    localStorage.setItem(KEY, value)
  } catch {
    // Then it is not suggested at all
  }
}
