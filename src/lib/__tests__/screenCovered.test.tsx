import { render, renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { RecoveryKeyBlocks } from '@/components/RecoveryKeyBlocks'
import { useCoverAfterMs } from '../screenCovered'

it('leaves two minutes to write down a recovery key, and thirty seconds elsewhere', () => {
  const { result } = renderHook(() => useCoverAfterMs())
  expect(result.current).toBe(30_000)
  const { unmount } = render(<RecoveryKeyBlocks recoveryKey="KG1-AAAA-BBBB" />)
  expect(result.current).toBe(120_000)
  unmount()
  expect(result.current).toBe(30_000)
})
