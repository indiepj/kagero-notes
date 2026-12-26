import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { announceCovered } from '@/lib/screenCovered'
import { PasswordInput } from '../PasswordInput'

const sources = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true })

function Form({ onSubmit }: { onSubmit: () => void }) {
  const [value, setValue] = useState('secret')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <PasswordInput label="今のマスターパスワード" value={value} onChange={setValue} />
      <button type="submit">送る</button>
    </form>
  )
}

describe('PasswordInput', () => {
  const field = () => screen.getByLabelText<HTMLInputElement>('今のマスターパスワード')
  const show = () => {
    fireEvent.click(screen.getByRole('button', { name: '今のマスターパスワードを表示' }))
    expect(field().type).toBe('text')
  }

  it('is hidden until the eye is pressed, and pressing it does not send the form', () => {
    const onSubmit = vi.fn()
    render(<Form onSubmit={onSubmit} />)
    expect(field().type).toBe('password')
    show()
    fireEvent.click(screen.getByRole('button', { name: '今のマスターパスワードを隠す' }))
    expect(field().type).toBe('password')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('hides itself when sent, emptied, covered, or no longer in front', () => {
    const onSubmit = vi.fn()
    render(<Form onSubmit={onSubmit} />)
    const hiders: (() => void)[] = [
      () => fireEvent.click(screen.getByRole('button', { name: '送る' })),
      () => act(announceCovered),
      () => fireEvent.blur(window),
      () => fireEvent.change(field(), { target: { value: '' } })
    ]
    for (const hide of hiders) {
      show()
      hide()
      expect(field().type).toBe('password')
    }
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('is the only field for a password in the app', () => {
    const others = Object.entries(sources)
      .filter(([file]) => !file.includes('__tests__') && !file.endsWith('/PasswordInput.tsx'))
      .filter(([, code]) => /type=(\{[^}]*)?["']password["']/.test(String(code)))
    expect(others.map(([file]) => file)).toEqual([])
    expect(Object.keys(sources).length).toBeGreaterThan(20)
  })
})
