import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ToastProvider, useToast } from '../ToastContext'

let api: ReturnType<typeof useToast>

function Capture() {
  api = useToast()
  return null
}

function renderToasts() {
  render(
    <ToastProvider>
      <Capture />
    </ToastProvider>
  )
}

describe('ToastProvider', () => {
  it('replaces an identical toast instead of stacking a copy', () => {
    renderToasts()
    act(() => {
      api.showSuccess('保存しました', '端末内に暗号化保存されました。')
      api.showSuccess('保存しました', '端末内に暗号化保存されました。')
      api.showSuccess('保存しました', '端末内に暗号化保存されました。')
    })
    expect(screen.getAllByText('保存しました')).toHaveLength(1)
  })

  it('shows at most three toasts, keeping the newest', () => {
    renderToasts()
    act(() => {
      for (const n of [1, 2, 3, 4, 5]) api.showInfo(`通知 ${n}`)
    })
    expect(screen.getAllByRole('status')).toHaveLength(3)
    expect(screen.queryByText('通知 2')).toBeNull()
    expect(screen.getByText('通知 5')).toBeTruthy()
  })
})
