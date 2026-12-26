import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MasterPasswordCreatorField } from '../MasterPasswordCreatorField'

const PASSWORD = 'kumo-ringo-kagi-semi-tanuki-hasami'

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
})
