import {
  Cloud,
  CloudAlert,
  CloudOff,
  CloudUpload,
  Lock,
  type LucideIcon,
  Settings,
  Trash2,
  X
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IconButton } from '@/components/IconButton'
import { Wordmark } from '@/components/Wordmark'
import { useConfirm } from '@/context/ConfirmContext'
import { useToast } from '@/context/ToastContext'
import { type DecryptedNote, useVault } from '@/context/VaultContext'
import { CloudUploadIncompleteError } from '@/context/vaultErrors'
import { useWideLayout } from '@/hooks/useWideLayout'
import { t } from '@/i18n'
import { triggerFileDownload } from '@/lib/backup'
import { cn, describeTitle, formatDateTime, formatFileTimestamp } from '@/lib/utils'
import { InstallSuggestion } from './InstallSuggestion'
import { NoteList } from './NoteList'
import { NotePane, type NotePaneHandle } from './NotePane'
import { OverwriteCloudVaultModal } from './OverwriteCloudVaultModal'
import { type SectionKey, SettingsDialog } from './settings/SettingsDialog'
import { TrashList } from './TrashList'
import { VersionFooter } from './VersionFooter'

/** The note on screen. `session` changes with every opening, so each one starts fresh */
interface OpenNote {
  /** null while a new note has not been stored yet */
  id: string | null
  session: number
}

export function NoteDashboard() {
  const {
    notes,
    trashedNotes,
    dirtyCount,
    isOnline,
    googleConnected,
    googleAccountEmail,
    cloudSyncState,
    lastSyncAt,
    vaultMismatch,
    connectGoogleDrive,
    syncNow,
    adoptCloudVault,
    inspectCloudVault,
    exportCloudVaultBackup,
    overwriteCloudVaultWithLocal,
    exportEncryptedBackupArchive,
    lockVault,
    moveNote,
    restoreNote,
    permanentlyDeleteNote
  } = useVault()
  const { showSuccess, showWarning, showError } = useToast()
  const confirm = useConfirm()
  const wide = useWideLayout()

  const [view, setView] = useState<'list' | 'trash'>('list')
  const [searchQuery, setSearchQuery] = useState('')
  const [sorting, setSorting] = useState(false)
  const [opened, setOpened] = useState<OpenNote | null>(null)
  const [settings, setSettings] = useState<SectionKey | null>(null)
  const [overwriteCloudOpen, setOverwriteCloudOpen] = useState(false)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLElement>(null)
  const paneRef = useRef<NotePaneHandle>(null)
  const sessionRef = useRef(0)

  const currentNote = useMemo(
    () => (opened?.id ? (notes.find((n) => n.id === opened.id) ?? null) : null),
    [notes, opened?.id]
  )

  // Beside the list there is always a note to look at: the top one until another is chosen.
  // Chosen once, not followed, so a list that changes never swaps out the note being written.
  const firstId = notes[0]?.id
  useEffect(() => {
    if (!wide || opened || !firstId) return
    sessionRef.current += 1
    setOpened({ id: firstId, session: sessionRef.current })
  }, [firstId, opened, wide])

  /** Every way of leaving a note goes through here, so nothing typed is left behind */
  const show = useCallback(async (id: string | null) => {
    if (paneRef.current && !(await paneRef.current.flush())) return
    sessionRef.current += 1
    setOpened({ id, session: sessionRef.current })
  }, [])

  const openNewNote = useCallback(() => {
    setView('list')
    setSearchQuery('')
    setSorting(false)
    if (listRef.current) listRef.current.scrollTop = 0
    void show(null)
  }, [show])

  const lock = useCallback(async () => {
    if (paneRef.current && !(await paneRef.current.flush())) {
      const ok = await confirm({
        title: t('保存できていない文字があります'),
        description: t('今ロックすると、最後に書いた分が消えます。'),
        confirmLabel: t('消してロックする'),
        cancelLabel: t('ロックしない'),
        tone: 'caution'
      })
      if (!ok) return
    }
    lockVault()
  }, [confirm, lockVault])

  const dialogOpen = settings !== null || overwriteCloudOpen
  const covered = dialogOpen || (!wide && opened !== null)

  // Global keyboard shortcuts (Cmd/Ctrl+K search, N new note, L lock)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (covered) return
      const mod = e.metaKey || e.ctrlKey
      if (!mod || e.shiftKey || e.altKey) return

      const key = e.key.toLowerCase()
      if (key === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      } else if (key === 'n') {
        e.preventDefault()
        openNewNote()
      } else if (key === 'l') {
        e.preventDefault()
        void lock()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [covered, lock, openNewNote])

  const query = searchQuery.trim().toLowerCase()
  const hits = useMemo(
    () =>
      query
        ? notes.filter(
            (n) => n.title.toLowerCase().includes(query) || n.content.toLowerCase().includes(query)
          )
        : notes,
    [notes, query]
  )

  const handleMove = (noteId: string, toIndex: number) => {
    moveNote(noteId, toIndex).catch((err) =>
      showError(t('並べ替えを保存できませんでした'), err instanceof Error ? err.message : undefined)
    )
  }

  const handleRestore = (noteId: string) => {
    restoreNote(noteId)
      .then(() => showSuccess(t('一覧の一番上に戻しました')))
      .catch((err) =>
        showError(t('元に戻せませんでした'), err instanceof Error ? err.message : undefined)
      )
  }

  const handlePermanentDelete = async (note: DecryptedNote) => {
    const ok = await confirm({
      title: t('完全に消しますか'),
      description: t('「{0}」を消します。元に戻せません。', describeTitle(note.title).name),
      confirmLabel: t('完全に消す'),
      cancelLabel: t('消さない'),
      tone: 'caution'
    })
    if (!ok) return
    try {
      await permanentlyDeleteNote(note.id)
      showSuccess(t('完全に消しました'))
    } catch (err) {
      showError(t('完全に消せませんでした'), err instanceof Error ? err.message : undefined)
    }
  }

  const handleSyncClick = async () => {
    if (cloudSyncState === 'reauth_required') {
      connectGoogleDrive()
      return
    }
    // An icon does not say that it leaves for Google: explain first
    if (!googleConnected) {
      setSettings('drive')
      return
    }
    const res = await syncNow()
    if (res.status === 'busy') return
    if (res.status === 'offline' || res.status === 'reauth_required' || res.status === 'error') {
      showError(t('同期できませんでした'), res.error)
      return
    }
    if (res.status === 'vault_mismatch') {
      showWarning(
        t('別のデータが見つかりました'),
        t('メモが消えるのを防ぐため、同期を止めました。一覧の上の案内を見てください。')
      )
      return
    }
    if (res.status !== 'ok') return
    if (res.conflictCopiesCreated > 0) {
      showWarning(
        t('{0}件のメモは、両方の内容を残しました', res.conflictCopiesCreated),
        t('別の端末でも書き直していました。見比べて、要らないほうをゴミ箱へ移してください。')
      )
    } else {
      showSuccess(
        t('同期しました'),
        t('受け取った{0}件、送った{1}件', res.notesDownloaded, res.notesUploaded)
      )
    }
  }

  const handleAdoptCloudVault = async () => {
    const total = notes.length + trashedNotes.length
    const ok = await confirm({
      title: t('Google Driveのデータに切り替えますか'),
      description: t(
        'この端末のメモ{0}件（ゴミ箱を含む）と書き直す前の内容をすべて消して、Google Driveのデータに入れ替えます。この端末のメモは、Google Driveには入っていません。残したいときは、先にバックアップを保存してください。',
        total
      ),
      confirmLabel: t('消して切り替える'),
      tone: 'caution',
      extraAction: {
        label: t('バックアップを保存する'),
        doneLabel: t('バックアップを保存しました'),
        run: async () => {
          const archive = await exportEncryptedBackupArchive(true)
          triggerFileDownload(
            JSON.stringify(archive, null, 2),
            `kagero-backup-${formatFileTimestamp()}.kagero.json`,
            'application/json;charset=utf-8'
          )
        }
      }
    })
    if (!ok) return
    try {
      await adoptCloudVault()
    } catch (err) {
      showError(t('切り替えられませんでした'), err instanceof Error ? err.message : undefined)
    }
  }

  const needsReauth = cloudSyncState === 'reauth_required'
  const syncFailed = !vaultMismatch && (needsReauth || cloudSyncState === 'error')
  // Sync that has stopped must not pass unnoticed: only then, and for a count, is there text
  const sync = ((): { icon: LucideIcon; text: string; shown?: string; stopped?: boolean } => {
    if (cloudSyncState === 'syncing') return { icon: CloudUpload, text: t('同期中') }
    if (!isOnline) return { icon: CloudOff, text: t('オフライン') }
    if (syncFailed || vaultMismatch) {
      const text = t('同期停止中')
      return { icon: CloudAlert, text, shown: text, stopped: true }
    }
    if (!googleConnected) return { icon: CloudOff, text: t('同期なし') }
    if (dirtyCount > 0) {
      return { icon: CloudUpload, text: t('未同期 {0}件', dirtyCount), shown: String(dirtyCount) }
    }
    return { icon: Cloud, text: t('同期済み') }
  })()
  const syncLabel = [
    sync.text,
    needsReauth
      ? t('押すとGoogle Driveにつなぎます')
      : googleConnected
        ? t('押すと同期します')
        : t('押すとGoogle Driveの設定を開きます'),
    lastSyncAt ? t('最後の同期 {0}', formatDateTime(lastSyncAt)) : null,
    googleAccountEmail
  ]
    .filter(Boolean)
    .join(t('、'))

  const empty = notes.length === 0 && !query
  const canSort = notes.length > 1 && !query
  const firstNoteAt = notes.map((note) => note.created_at).sort()[0]

  const newNoteButton = (className: string) => (
    <button
      type="button"
      onClick={openNewNote}
      title={t('新しいメモ (⌘N)')}
      className={cn('kagero-btn-primary', className)}
    >
      {t('新しいメモ')}
    </button>
  )

  const list = (
    <>
      <header
        className={cn(
          'flex shrink-0 items-center justify-between',
          wide ? 'h-[76px] px-6' : 'h-[68px] pr-2 pl-5'
        )}
      >
        <div className="flex min-w-0 items-center">
          <h1 className="shrink-0">
            <Wordmark
              place="bar"
              className={wide ? 'w-[92px] xl:w-[128px]' : 'w-[84px] min-[375px]:w-[124px]'}
            />
          </h1>
          <IconButton
            icon={sync.icon}
            label={syncLabel}
            disabled={cloudSyncState === 'syncing'}
            onClick={() => void handleSyncClick()}
            className={cn(
              'text-sm',
              // The icon stays where it is without text
              sync.shown && 'justify-start pl-3',
              sync.stopped && 'font-semibold text-[var(--kagero-warn)]'
            )}
          >
            {sync.shown && (
              <span
                className={cn(
                  'whitespace-nowrap',
                  // No room beside the next button here. The list says it in full below
                  sync.stopped && 'max-[359px]:hidden lg:max-xl:hidden'
                )}
              >
                {sync.shown}
              </span>
            )}
          </IconButton>
        </div>
        {wide ? (
          newNoteButton('shrink-0')
        ) : (
          <div className="flex shrink-0">
            <IconButton icon={Settings} label={t('設定')} onClick={() => setSettings('recovery')} />
            <IconButton icon={Lock} label={t('ロック')} onClick={() => void lock()} />
          </div>
        )}
      </header>

      {!empty && (
        <div className="flex h-[62px] shrink-0 items-center gap-4 border-b border-[var(--kagero-text)] pr-4 pb-3 pl-5 lg:px-6">
          {sorting ? (
            <span className="flex-1 text-base font-semibold">{t('並べ替え中')}</span>
          ) : (
            <div className="relative min-w-0 flex-1">
              <input
                ref={searchInputRef}
                type="text"
                inputMode="search"
                enterKeyHint="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('{0}件から探す', notes.length)}
                aria-label={t('メモを探す')}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="vault-input kagero-search h-[46px] w-full pr-12 text-base"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('探すのをやめる')}
                  className="absolute top-0 right-0 grid h-[46px] w-12 place-items-center"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
          )}
          {query && (
            <span role="status" className="min-w-14 text-right text-sm tabular-nums">
              {t('{0}件', hits.length)}
            </span>
          )}
          {canSort && (
            <button
              type="button"
              onClick={() => setSorting((on) => !on)}
              className={cn('shrink-0', sorting ? 'kagero-btn-primary' : 'kagero-link h-12')}
            >
              {sorting ? t('終わる') : t('並べ替える')}
            </button>
          )}
        </div>
      )}

      <main
        ref={listRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain *:shrink-0"
      >
        {vaultMismatch && (
          <div
            role="alert"
            className="space-y-3 border-b border-[var(--kagero-text)] bg-[var(--kagero-surface)] px-5 py-4 lg:px-6"
          >
            <h2 className="text-base leading-snug font-semibold text-[var(--kagero-warn)]">
              {t('Google Driveに別のデータがあるため、同期を止めました')}
            </h2>
            <p className="text-sm leading-relaxed">
              {t(
                'どちらかが上書きされて消えるのを防ぐためです。この端末のメモを残したいときは、先にバックアップを保存してください。'
              )}
            </p>
            <p className="text-sm text-[var(--kagero-muted)] [overflow-wrap:anywhere]">
              {t(
                'Google DriveのデータID {0}{1}',
                vaultMismatch.remoteVaultId.slice(0, 8),
                googleAccountEmail && t('、{0}', googleAccountEmail)
              )}
            </p>
            <div className="kagero-actions kagero-actions-card">
              <button
                type="button"
                onClick={() => setSettings('backup')}
                className="kagero-btn-ghost"
              >
                {t('先にバックアップを保存する')}
              </button>
              <button
                type="button"
                onClick={() => void handleAdoptCloudVault()}
                className="kagero-btn-caution"
              >
                {t('Google Driveのデータに切り替える')}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setOverwriteCloudOpen(true)}
              className="kagero-link min-h-11 text-left text-sm leading-relaxed"
            >
              {t('Google Driveのデータを開けないとき（消して、この端末のデータで上書きする）')}
            </button>
          </div>
        )}

        {syncFailed && !query && !sorting && (
          <div
            role="alert"
            className="border-b border-[var(--kagero-text)] bg-[var(--kagero-surface)] px-5 pt-4 pb-[18px] lg:px-6"
          >
            <h2 className="text-base leading-snug font-semibold text-[var(--kagero-warn)]">
              {t('Google Driveに同期できていません')}
            </h2>
            <p className="mt-0.5 mb-3 text-sm leading-relaxed">
              {dirtyCount > 0
                ? t('{0}件の変更が、まだこの端末にしかありません。', dirtyCount)
                : t('ほかの端末で書いた内容が、ここにはまだ届いていないかもしれません。')}
            </p>
            <button
              type="button"
              onClick={() => void handleSyncClick()}
              className="kagero-btn-primary kagero-action"
            >
              {googleConnected && !needsReauth
                ? t('もう一度同期する')
                : t('Google Driveにつなぎ直す')}
            </button>
          </div>
        )}

        {/* Never on top of something that matters more */}
        {!empty && !query && !sorting && !syncFailed && !vaultMismatch && (
          <InstallSuggestion firstNoteAt={firstNoteAt} />
        )}

        {empty ? (
          <div className="border-t border-[var(--kagero-text)] px-5 pt-8 lg:px-6">
            <h2 className="kagero-title text-2xl leading-snug">{t('まだメモがありません')}</h2>
            <p className="mt-2.5 mb-7 text-base leading-[30px]">
              {t(
                'パスワード、暗証番号、人に見せたくない情報などを書いておけます。書いたものは、この端末の中で暗号化して保存します。'
              )}
            </p>
            {!wide && (
              <button
                type="button"
                onClick={openNewNote}
                className="kagero-btn-primary kagero-btn-large w-full"
              >
                {t('最初のメモを書く')}
              </button>
            )}
          </div>
        ) : hits.length === 0 ? (
          <p className="px-5 py-7 text-base leading-relaxed font-semibold [overflow-wrap:anywhere] lg:px-6">
            {t('「{0}」を含むメモはありません', searchQuery.trim())}
          </p>
        ) : (
          <NoteList
            notes={hits}
            currentId={wide ? (opened?.id ?? null) : null}
            sorting={sorting}
            scrollRef={listRef}
            onOpen={(id) => void show(id)}
            onMove={handleMove}
          />
        )}

        {/* Only while there is something in it. Below a short list it drops to the foot of the screen,
            just above the button for a new note */}
        {!wide && !query && !sorting && trashedNotes.length > 0 && (
          <button
            type="button"
            onClick={() => setView('trash')}
            aria-label={t('ゴミ箱 {0}件', trashedNotes.length)}
            className="mt-auto flex min-h-[63px] w-full items-center justify-between px-5 text-base"
          >
            <Trash2 aria-hidden="true" className="h-6 w-6" strokeWidth={1.5} />
            <span className="text-[var(--kagero-muted)]">{t('{0}件', trashedNotes.length)}</span>
          </button>
        )}
      </main>

      {sorting ? (
        <footer className="shrink-0 border-t border-[var(--kagero-text)] px-5 py-4 text-sm lg:px-6">
          {t('3本線を押したまま、上下に動かします。')}
        </footer>
      ) : wide ? (
        <footer className="flex shrink-0 items-center border-t border-[var(--kagero-text)] px-3 py-1">
          <IconButton icon={Settings} label={t('設定')} onClick={() => setSettings('recovery')} />
          {trashedNotes.length > 0 && (
            <IconButton
              icon={Trash2}
              label={t('ゴミ箱 {0}件', trashedNotes.length)}
              onClick={() => setView('trash')}
              className="px-3"
            >
              <span className="text-sm tabular-nums">{trashedNotes.length}</span>
            </IconButton>
          )}
          <IconButton
            icon={Lock}
            label={t('ロック')}
            shortcut="⌘L"
            onClick={() => void lock()}
            className="ml-auto"
          />
        </footer>
      ) : (
        !empty && (
          <footer className="shrink-0 border-t border-[var(--kagero-text)] px-5 pt-2.5">
            {newNoteButton('kagero-btn-large w-full')}
          </footer>
        )
      )}
    </>
  )

  return (
    <div className="vault-backdrop safe-top flex h-dvh flex-col overflow-hidden text-[var(--kagero-text)]">
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            'flex min-h-0 min-w-0 flex-col',
            wide
              ? 'w-[36%] max-w-[460px] min-w-[340px] border-r border-[var(--kagero-text)]'
              : 'flex-1'
          )}
        >
          {view === 'trash' ? (
            <TrashList
              notes={trashedNotes}
              onClose={() => setView('list')}
              onRestore={handleRestore}
              onDelete={(note) => void handlePermanentDelete(note)}
            />
          ) : (
            list
          )}
        </div>

        {opened && (
          <NotePane
            key={opened.session}
            ref={paneRef}
            note={currentNote}
            layout={wide ? 'side' : 'screen'}
            active={!dialogOpen}
            onClose={() => setOpened(null)}
            onSaved={(savedId) =>
              setOpened((prev) => (prev && prev.id === null ? { ...prev, id: savedId } : prev))
            }
          />
        )}
        {!opened && wide && (
          <section
            aria-label={t('メモ')}
            className="flex flex-1 items-start bg-[var(--kagero-surface)] p-16"
          >
            <button
              type="button"
              onClick={openNewNote}
              className="kagero-btn-primary kagero-btn-large"
            >
              {t('最初のメモを書く')}
            </button>
          </section>
        )}
      </div>
      <VersionFooter
        className={wide ? 'border-t border-[var(--kagero-text)] py-0.5' : 'safe-bottom pt-2'}
      />

      {settings && <SettingsDialog section={settings} onClose={() => setSettings(null)} />}

      {vaultMismatch && (
        <OverwriteCloudVaultModal
          open={overwriteCloudOpen}
          remoteVaultId={vaultMismatch.remoteVaultId}
          remoteCreatedAt={vaultMismatch.remoteVault.created_at}
          onInspect={inspectCloudVault}
          onBackup={exportCloudVaultBackup}
          googleAccountEmail={googleAccountEmail}
          onClose={() => setOverwriteCloudOpen(false)}
          onConfirmOverwrite={async (expectedRemoteVaultId) => {
            try {
              await overwriteCloudVaultWithLocal(expectedRemoteVaultId)
            } catch (err) {
              // Nothing is left to overwrite: this dialog is done, only the upload must resume
              if (!(err instanceof CloudUploadIncompleteError)) throw err
              setOverwriteCloudOpen(false)
              showError(t('途中で止まりました'), err.message)
              return
            }
            setOverwriteCloudOpen(false)
            showSuccess(
              t('Google Driveのデータを上書きしました'),
              t('この端末のデータを保存しました。')
            )
          }}
        />
      )}
    </div>
  )
}
