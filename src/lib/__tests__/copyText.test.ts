import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from '../copyText'

const refused = new DOMException('refused', 'NotAllowedError')
const clipboard = (writeText: () => Promise<void>) =>
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'execCommand')
  document.body.replaceChildren()
})

describe('copyText', () => {
  it('copies the old way where the clipboard is refused, and leaves nothing behind', async () => {
    clipboard(vi.fn().mockRejectedValue(refused))
    const button = document.body.appendChild(document.createElement('button'))
    button.focus()
    let copied = ''
    document.execCommand = vi.fn(() => {
      copied = (document.activeElement as HTMLTextAreaElement).value ?? ''
      return true
    })
    await copyText('ひみつ\n2行目')
    expect(document.execCommand).toHaveBeenCalledExactlyOnceWith('copy')
    expect(copied).toBe('ひみつ\n2行目')
    expect(document.querySelector('textarea')).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('says so when neither way works', async () => {
    clipboard(vi.fn().mockRejectedValue(refused))
    document.execCommand = vi.fn(() => false)
    await expect(copyText('ひみつ')).rejects.toBe(refused)
    expect(document.querySelector('textarea')).toBeNull()
  })
})
