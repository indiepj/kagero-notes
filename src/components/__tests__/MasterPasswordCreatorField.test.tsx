import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '@/context/ConfirmContext'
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
      <ConfirmProvider>
        <Host />
      </ConfirmProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'ランダムな単語で作る' }))
    fireEvent.click(await screen.findByRole('button', { name: '別の文にする' }))
    const chosen = screen.getByTestId('passphrase-scene').textContent
    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードにする' }))
    expect(screen.getByTestId('written-scene').textContent).toBe(chosen)

    // Out of Kagero only after the warning, and only with a yes
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPTで絵にする' }))
    expect(screen.getByRole('alertdialog').textContent).toContain('6語が全部入っています')
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(open).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'ChatGPTで絵にする' }))
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPTに送る' }))
    await waitFor(() => expect(open).toHaveBeenCalledOnce())
    const url = new URL(open.mock.calls[0][0] as string)
    expect(url.origin).toBe('https://chatgpt.com')
    expect(url.searchParams.get('q')).toContain(chosen)
    expect(open.mock.calls[0][2]).toContain('noreferrer')
    open.mockRestore()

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
