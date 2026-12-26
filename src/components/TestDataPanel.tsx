import { FlaskConical, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { getLanguage, t } from '@/i18n'
import { sampleNotes } from '@/lib/sampleNotes'

/** Only in builds for trying things out: see __TEST_TOOLS__ in vite.config.ts */
export function TestDataPanel() {
  const { saveNote } = useVault()
  const { showSuccess, showError } = useToast()
  const [adding, setAdding] = useState(false)

  const add = async () => {
    setAdding(true)
    try {
      // Each new note goes on top, so the last one first
      const notes = [...sampleNotes(getLanguage())].reverse()
      for (const note of notes) await saveNote(note)
      showSuccess(t('{0}件のメモを追加しました', notes.length))
    } catch (err) {
      showError(t('保存できませんでした'), err instanceof Error ? err.message : undefined)
    } finally {
      setAdding(false)
    }
  }

  return (
    <section className="kagero-section space-y-3.5 p-4">
      <div className="flex items-start gap-3">
        <span className="kagero-icon-well">
          <FlaskConical className="h-5 w-5" />
        </span>
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold">{t('ダミーのメモを追加する')}</h3>
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              'でたらめな内容のメモを、押すたびに10件ずつ足します。Google Driveにつないでいると、ダミーも同期されます。このボタンは確認用の版にだけ出ます。'
            )}
          </p>
        </div>
      </div>
      <button
        type="button"
        disabled={adding}
        onClick={() => void add()}
        className="kagero-btn-primary kagero-action"
      >
        {adding && <Loader2 className="h-4 w-4 animate-spin" />}
        {t('10件追加する')}
      </button>
    </section>
  )
}
