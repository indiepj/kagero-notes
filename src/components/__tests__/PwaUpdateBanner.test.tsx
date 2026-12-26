import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { onBeforeUpdate } from '@/lib/beforeUpdate'
import config from '../../../vite.config.ts?raw'
import { PwaUpdateBanner } from '../PwaUpdateBanner'

const pwa = vi.hoisted(() => ({ needRefresh: false, update: vi.fn(), dismiss: vi.fn() }))
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [pwa.needRefresh, pwa.dismiss],
    updateServiceWorker: pwa.update
  })
}))

describe('PwaUpdateBanner', () => {
  beforeEach(() => {
    pwa.needRefresh = false
    pwa.update.mockClear()
  })

  it('is set up so that a new version never reloads the page by itself', () => {
    expect(config).toContain("registerType: 'prompt'")
    expect(config).not.toContain('skipWaiting')
  })

  it('shows nothing until there is a new version, then updates only when asked', async () => {
    const { rerender } = render(<PwaUpdateBanner />)
    expect(screen.queryByRole('status')).toBeNull()

    pwa.needRefresh = true
    rerender(<PwaUpdateBanner />)
    expect(pwa.update).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '更新' }))
    await waitFor(() => expect(pwa.update).toHaveBeenCalledOnce())
  })

  it('does not reload over a text that could not be saved', async () => {
    pwa.needRefresh = true
    const off = onBeforeUpdate(async () => false)
    render(<PwaUpdateBanner />)
    fireEvent.click(screen.getByRole('button', { name: '更新' }))
    await act(async () => {})
    expect(pwa.update).not.toHaveBeenCalled()
    off()
  })
})
