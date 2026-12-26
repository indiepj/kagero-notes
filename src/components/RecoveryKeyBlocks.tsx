import { t } from '@/i18n'
import { useCoverLater } from '@/lib/screenCovered'

/** 「KG1-XXXX-…」をハイフン区切りのブロックに分け、01から連番を振る（01〜15） */
function splitRecoveryKey(formatted: string): { pos: string; text: string }[] {
  return formatted
    .split('-')
    .filter(Boolean)
    .map((text, i) => ({ pos: String(i + 1).padStart(2, '0'), text }))
}

interface RecoveryKeyBlocksProps {
  recoveryKey: string
}

/**
 * 緊急用リカバリーキーを番号付きブロック（01〜15）で表示する。
 * クリップボード履歴に残さないため、コピーボタンは置かない。
 */
export function RecoveryKeyBlocks({ recoveryKey }: RecoveryKeyBlocksProps) {
  useCoverLater()
  return (
    <div className="rounded-xl border border-[var(--kagero-accent)]/30 bg-[var(--kagero-bg)] p-4">
      <ol
        aria-label={t('緊急用リカバリーキー（ブロックごと）')}
        className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-1.5"
      >
        {splitRecoveryKey(recoveryKey).map((g) => (
          <li
            key={g.pos}
            className="flex items-baseline gap-2 rounded-lg border border-[var(--kagero-border)] bg-[var(--kagero-surface)]/60 px-2 py-1.5"
          >
            <span className="select-none text-xs text-[var(--kagero-muted)] tabular-nums">
              {g.pos}
            </span>
            <span className="font-mono text-base font-semibold tracking-widest text-[var(--kagero-accent)]">
              {g.text}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
