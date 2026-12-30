import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/context/ToastContext'
import { MasterPasswordCreatorField } from '../MasterPasswordCreatorField'

const PASSWORD = 'kumo-ringo-kagi-semi-tanuki-hasami'

function Host() {
  const [value, setValue] = useState('')
  return (
    <MasterPasswordCreatorField
      id="pw"
      value={value}
      onChange={setValue}
      writtenDown={false}
      onWrittenDownChange={vi.fn()}
      strength={
        { ready: true, score: 4, label: '非常に強い' } as Parameters<
          typeof MasterPasswordCreatorField
        >[0]['strength']
      }
      isPasswordValid={value !== ''}
    />
  )
}

describe('MasterPasswordCreatorField', () => {
  it('shows the password in plain text only while the eye toggle is on', () => {
    render(
      <MasterPasswordCreatorField
        id="pw"
        value={PASSWORD}
        onChange={vi.fn()}
        writtenDown={false}
        onWrittenDownChange={vi.fn()}
        strength={
          { ready: true, score: 4, label: '非常に強い' } as Parameters<
            typeof MasterPasswordCreatorField
          >[0]['strength']
        }
        isPasswordValid={true}
      />
    )
    const input = document.getElementById('pw') as HTMLInputElement
    expect(input.type).toBe('password')
    expect(screen.queryByText(PASSWORD)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '表示して書き写す' }))
    expect(screen.getByText(PASSWORD)).toBeTruthy()
    expect(input.type).toBe('text')

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードを隠す' }))
    expect(screen.queryByText(PASSWORD)).toBeNull()
    expect(input.type).toBe('password')
  })

  it('keeps the chosen sentence beside the words it was made of, and hides it with them', async () => {
    render(
      <ToastProvider>
        <Host />
      </ToastProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'ランダムな単語で作る' }))
    fireEvent.click(await screen.findByRole('button', { name: '別の文にする' }))
    const chosen = screen.getByTestId('passphrase-scene').textContent
    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードにする' }))
    expect(screen.getByTestId('written-scene').textContent).toBe(chosen)
    // The way to have it drawn starts closed, and advises against it first
    const prompt = screen.getByTestId('picture-prompt')
    expect(prompt.textContent).toContain(chosen)
    const hint = prompt.closest('details') as HTMLDetailsElement
    expect(hint.open).toBe(false)
    expect(hint.querySelector('p')?.textContent).toContain('おすすめはしません')
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    fireEvent.click(within(hint).getByText('コピー'))
    expect(await screen.findByText('コピーしました')).toBeTruthy()
    expect(writeText).toHaveBeenCalledExactlyOnceWith(prompt.textContent)
    vi.unstubAllGlobals()

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードを隠す' }))
    expect(screen.queryByTestId('written-scene')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '表示して書き写す' }))
    expect(screen.getByTestId('written-scene')).toBeTruthy()
    // The sentence no longer tells what is in the field
    const input = document.getElementById('pw') as HTMLInputElement
    fireEvent.change(input, { target: { value: PASSWORD } })
    expect(screen.queryByTestId('written-scene')).toBeNull()
  })
})
