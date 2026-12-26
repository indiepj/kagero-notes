import { Lock, X } from 'lucide-react'
import { Activity, type ReactNode, useEffect, useRef, useState } from 'react'
import { useVault } from '@/context/VaultContext'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { useVisualViewportFrame } from '@/hooks/useVisualViewportFrame'
import { t } from '@/i18n'
import { install, useCanInstall } from '@/lib/installPrompt'
import { cn } from '@/lib/utils'
import { AppVersion } from '../AppVersion'
import { IconButton } from '../IconButton'
import { LanguagePicker } from '../LanguageSwitch'
import { TestDataPanel } from '../TestDataPanel'
import { BackupSettings } from './BackupSettings'
import { DriveSettings } from './DriveSettings'
import { ExportSettings } from './ExportSettings'
import { MasterPasswordSettings, type SettingsFlow } from './MasterPasswordSettings'
import { PasswordChangeSteps } from './PasswordChangeSteps'
import { RecoveryKeySettings } from './RecoveryKeySettings'
import { RekeySteps } from './RekeySteps'
import { ResetSettings } from './ResetSettings'
import { UsageSettings } from './UsageSettings'

export type SectionKey =
  'recovery' | 'password' | 'backup' | 'drive' | 'export' | 'language' | 'usage' | 'test' | 'reset'

interface Section {
  key: SectionKey
  label: string
  content: ReactNode
}

/** Mounted only while it is open, so passwords and keys typed here are gone when it closes */
export function SettingsDialog({
  section = 'recovery',
  onClose
}: {
  section?: SectionKey
  onClose: () => void
}) {
  const { vaultDoc, storagePersisted } = useVault()
  const canInstall = useCanInstall()
  const [tab, setTab] = useState<SectionKey>(section)
  const [opened, setOpened] = useState<ReadonlySet<SectionKey>>(() => new Set([tab]))
  const [flow, setFlow] = useState<SettingsFlow | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  useFocusTrap(dialogRef, true)
  useModalBackHandler(true, 'safety-net', onClose)
  const viewportFrame = useVisualViewportFrame(true)

  // Nested sheets (password guide, passphrase) handle Escape in the capture phase first
  useEffect(() => {
    if (flow) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [flow, onClose])

  if (!vaultDoc) return null

  const openSection = (key: SectionKey) => {
    bodyRef.current?.scrollTo?.({ top: 0 })
    setTab(key)
    setOpened((before) => new Set(before).add(key))
  }

  const sections: Section[] = [
    { key: 'recovery', label: t('緊急用リカバリーキー'), content: <RecoveryKeySettings /> },
    {
      key: 'password',
      label: t('マスターパスワード'),
      content: <MasterPasswordSettings onStart={setFlow} />
    },
    { key: 'backup', label: t('バックアップ'), content: <BackupSettings /> },
    { key: 'drive', label: 'Google Drive', content: <DriveSettings onClose={onClose} /> },
    {
      key: 'export',
      label: t('エクスポート'),
      content: <ExportSettings onOpenBackup={() => openSection('backup')} />
    },
    { key: 'language', label: t('言語'), content: <LanguagePicker /> },
    { key: 'usage', label: t('利用数'), content: <UsageSettings /> },
    ...(__TEST_TOOLS__
      ? [{ key: 'test' as const, label: t('テスト'), content: <TestDataPanel /> }]
      : []),
    { key: 'reset', label: t('初期化'), content: <ResetSettings onClose={onClose} /> }
  ]

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Backdrop dismiss; Escape key is handled on window */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop dismiss; Escape key is handled on window */}
      <div
        className={cn(
          'fixed inset-0 z-40 flex items-start justify-center bg-[var(--kagero-text)]/60 sm:p-4',
          // The steps differ in height: hung from the top, their buttons do not jump about
          flow ? 'sm:pt-[5dvh]' : 'sm:items-center'
        )}
        // What was typed in the steps would be lost to a click that missed
        onClick={flow ? undefined : onClose}
      >
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: Stops click propagation to backdrop */}
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('設定')}
          onClick={(e) => e.stopPropagation()}
          // On phones, fit to the visible area above the keyboard (see NotePane)
          style={
            viewportFrame
              ? {
                  height: viewportFrame.height,
                  transform: `translateY(${viewportFrame.offsetTop}px)`
                }
              : undefined
          }
          className="vault-backdrop relative flex h-dvh w-full flex-col overflow-hidden safe-top sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-3xl sm:border sm:border-[var(--kagero-border)]"
        >
          {flow === 'password' && <PasswordChangeSteps onLeave={() => setFlow(null)} />}
          {flow === 'rekey' && <RekeySteps onLeave={() => setFlow(null)} />}
          <Activity mode={flow ? 'hidden' : 'visible'}>
            <header className="relative shrink-0 overflow-hidden">
              <div className="relative z-10 flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6">
                <div>
                  <h2 className="kagero-title text-2xl leading-tight text-[var(--kagero-text)]">
                    {t('設定')}
                  </h2>
                </div>
                <IconButton
                  icon={X}
                  label={t('閉じる')}
                  onClick={onClose}
                  className="-mr-3 shrink-0"
                />
              </div>
              <p className="relative z-10 px-5 pb-3 text-xs text-[var(--kagero-muted)] sm:px-6">
                {t('データID ')}
                <span className="font-mono">{vaultDoc.vault_id.slice(0, 8)}</span>
                {storagePersisted === false && (
                  <span className="mt-1 block">
                    {t(
                      'メモがブラウザに消されることがあります。ホーム画面に追加すると、防ぎやすくなります。'
                    )}
                  </span>
                )}
                {storagePersisted === true && (
                  <span className="mt-1 block">
                    {t('メモがブラウザに消されにくい設定になっています。')}
                  </span>
                )}
                {canInstall && (
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="kagero-link mt-1 block min-h-11 text-sm"
                  >
                    {t('Kageroをインストールする')}
                  </button>
                )}
              </p>
            </header>

            {/* Section switcher. Wraps instead of scrolling sideways: the last
              section was off-screen at every width, with nothing hinting that it existed */}
            <nav
              aria-label={t('設定の区分')}
              className="flex shrink-0 flex-wrap gap-2 px-5 pb-3 pointer-coarse:gap-y-2.5 sm:px-6"
            >
              {sections.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => openSection(key)}
                  aria-current={tab === key ? 'page' : undefined}
                  className={cn(
                    tab === key ? 'kagero-chip-active' : 'kagero-chip',
                    key === 'reset' &&
                      tab !== key &&
                      'border-[var(--kagero-warn)]/35 text-[var(--kagero-warn)]'
                  )}
                >
                  {label}
                </button>
              ))}
            </nav>

            {/* Body */}
            <div
              ref={bodyRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-4 sm:px-6"
            >
              {/* A section keeps what was begun in it, such as a new recovery key, while another is open */}
              {sections
                .filter(({ key }) => opened.has(key))
                .map(({ key, content }) => (
                  <Activity key={key} mode={key === tab ? 'visible' : 'hidden'}>
                    <div className="space-y-4">{content}</div>
                  </Activity>
                ))}
            </div>

            <footer className="shrink-0 border-t border-[var(--kagero-border)]/60 px-5 pt-3 text-center safe-bottom">
              <p className="inline-flex items-center gap-1.5 text-xs text-[var(--kagero-muted)]">
                <Lock className="h-3 w-3" />
                {t('すべてのメモはこの端末内で暗号化されます')}
              </p>
              <div>
                <AppVersion {...__APP_VERSION__} />
              </div>
            </footer>
          </Activity>
        </div>
      </div>
    </>
  )
}
