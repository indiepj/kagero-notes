import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/context/ToastContext'
import { isIosDevice, isStandaloneDisplay, requiresHomeScreenInstall } from '../homeScreen'
import { SetupVaultFlow } from '../SetupVaultFlow'

vi.mock('@/context/VaultContext', () => ({
  useVault: () => ({
    prepareNewVault: vi.fn(),
    commitNewVault: vi.fn(),
    importReplaceBackup: vi.fn(),
    connectGoogleDrive: vi.fn()
  })
}))

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const IPAD_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'

const fakeWindow = (userAgent: string, opts: { touch?: number; standalone?: boolean } = {}) => ({
  navigator: { userAgent, maxTouchPoints: opts.touch ?? 0, standalone: opts.standalone },
  matchMedia: () => ({ matches: false })
})

describe('homeScreen detection', () => {
  it('detects iPhone and iPadOS (desktop UA with touch) but not a Mac or Android', () => {
    expect(isIosDevice(fakeWindow(IPHONE_SAFARI).navigator)).toBe(true)
    expect(isIosDevice(fakeWindow(IPAD_DESKTOP_UA, { touch: 5 }).navigator)).toBe(true)
    expect(isIosDevice(fakeWindow(IPAD_DESKTOP_UA, { touch: 0 }).navigator)).toBe(false)
    expect(isIosDevice(fakeWindow(ANDROID_CHROME, { touch: 5 }).navigator)).toBe(false)
  })

  it('treats navigator.standalone or display-mode: standalone as the Home Screen app', () => {
    expect(isStandaloneDisplay(fakeWindow(IPHONE_SAFARI, { standalone: true }))).toBe(true)
    expect(
      isStandaloneDisplay({
        navigator: { userAgent: IPHONE_SAFARI, maxTouchPoints: 5 },
        matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' })
      })
    ).toBe(true)
    expect(isStandaloneDisplay(fakeWindow(IPHONE_SAFARI))).toBe(false)
  })

  it('requires installation only for iOS/iPadOS in a browser tab', () => {
    expect(requiresHomeScreenInstall(fakeWindow(IPHONE_SAFARI))).toBe(true)
    expect(requiresHomeScreenInstall(fakeWindow(IPHONE_SAFARI, { standalone: true }))).toBe(false)
    expect(requiresHomeScreenInstall(fakeWindow(ANDROID_CHROME, { touch: 5 }))).toBe(false)
    expect(requiresHomeScreenInstall(undefined)).toBe(false)
  })
})

describe('SetupVaultFlow on iPhone', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('hides vault creation and restore in an iPhone browser tab and shows the install steps', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE_SAFARI)

    render(
      <ToastProvider>
        <SetupVaultFlow />
      </ToastProvider>
    )

    expect(screen.getByText('まずホーム画面に追加してください')).toBeTruthy()
    expect(screen.queryByText('Step')).toBeNull()
    expect(screen.queryByRole('button', { name: '新しく始める' })).toBeNull()
    expect(screen.queryByLabelText('マスターパスワード')).toBeNull()
    expect(screen.queryByText(/次へ：緊急用リカバリーキーを保管/)).toBeNull()
    expect(screen.queryByText('Google Driveから引き継ぐ')).toBeNull()
    expect(screen.queryByText(/バックアップ（.kagero.json）から戻す/)).toBeNull()
  })

  it('shows the normal setup form on non-iOS browsers', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ANDROID_CHROME)

    render(
      <ToastProvider>
        <SetupVaultFlow />
      </ToastProvider>
    )

    expect(screen.queryByText('まずホーム画面に追加してください')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '新しく始める' }))
    expect(screen.getByLabelText('マスターパスワード')).toBeTruthy()
  })
})
