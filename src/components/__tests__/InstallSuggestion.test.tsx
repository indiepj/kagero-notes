import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { listenForInstallPrompt } from '@/lib/installPrompt'
import { InstallSuggestion } from '../InstallSuggestion'

const FIRST_NOTE = '2026-12-20T09:00:00+09:00'

/** What Chrome sends when Kagero could be installed */
function offer() {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => {})
  })
  act(() => void window.dispatchEvent(event))
  return event
}

describe('InstallSuggestion', () => {
  beforeAll(listenForInstallPrompt)
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T09:00:00+09:00') })
  })
  afterEach(() => {
    act(() => void window.dispatchEvent(new Event('appinstalled')))
    vi.useRealTimers()
  })

  const open = (day?: string, firstNoteAt: string | undefined = FIRST_NOTE) => {
    cleanup()
    if (day) vi.setSystemTime(new Date(`${day}T09:00:00+09:00`))
    render(<InstallSuggestion firstNoteAt={firstNoteAt} />)
    return screen.queryByRole('button', { name: 'インストール' }) !== null
  }

  it('is there only when the browser can install, and keeps the browser from asking itself', () => {
    expect(open()).toBe(false)
    expect(offer().defaultPrevented).toBe(true)
    expect(open()).toBe(true)
    act(() => void window.dispatchEvent(new Event('appinstalled')))
    expect(open()).toBe(false)
  })

  it('waits until the day after the first note', () => {
    offer()
    expect(open('2026-12-20')).toBe(false)
    expect(open('2026-12-21')).toBe(true)
  })

  it('gives up by itself after three days, and never comes back once closed', () => {
    offer()
    const days = ['2026-12-21', '2026-12-21', '2026-12-23', '2026-12-30', '2026-12-31']
    expect(days.map((day) => open(day))).toEqual([true, true, true, true, false])

    localStorage.clear()
    expect(open('2027-01-05')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'この案内を今後出さない' }))
    expect(screen.queryByRole('button')).toBeNull()
    expect(open('2027-01-06')).toBe(false)
  })

  it('asks the browser once, and does not return whatever the answer was', () => {
    const event = offer()
    open()
    fireEvent.click(screen.getByRole('button', { name: 'インストール' }))
    expect(event.prompt).toHaveBeenCalledTimes(1)
    offer()
    expect(open('2026-12-25')).toBe(false)
  })
})
