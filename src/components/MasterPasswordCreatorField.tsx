import { useState } from 'react'
import { type TextKey, t } from '@/i18n'
import type { Passphrase } from '@/lib/passphrase/generate'
import type { usePasswordStrength } from '@/lib/passwordStrength'
import { cn } from '@/lib/utils'
import { MasterPasswordGuideModal } from './MasterPasswordGuideModal'
import { PassphraseGenerator } from './PassphraseGenerator'
import { PasswordInput } from './PasswordInput'
import { Scene } from './Scene'
import { ScenePicture } from './ScenePicture'
import { strengthBarClass, strengthTextClass } from './strengthStyle'

interface MasterPasswordCreatorFieldProps {
  id: string
  label?: string
  value: string
  onChange: (value: string) => void
  writtenDown: boolean
  onWrittenDownChange: (checked: boolean) => void
  strength: ReturnType<typeof usePasswordStrength>
  isPasswordValid: boolean
}

/**
 * 初期設定・復旧・パスワード変更の3画面で共用する新しいマスターパスワード入力UI。
 * 確認欄は置かず、等幅表示（目のアイコンで表示中のときだけ）＋紙に書き写したチェックで次ステップ（見ずに入力する照合）へ進む。
 */
export function MasterPasswordCreatorField({
  id,
  label = t('マスターパスワード'),
  value,
  onChange,
  writtenDown,
  onWrittenDownChange,
  strength,
  isPasswordValid
}: MasterPasswordCreatorFieldProps) {
  const [showPassword, setShowPassword] = useState(false)
  const [showPwGuide, setShowPwGuide] = useState(false)
  const [genTrigger, setGenTrigger] = useState(0)
  // Only for as long as this screen is open. The sentence is never saved
  const [drawn, setDrawn] = useState<{ phrase: Passphrase; scene: TextKey } | null>(null)

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <label
            className="block whitespace-nowrap text-sm font-medium text-[var(--kagero-muted)]"
            htmlFor={id}
          >
            {label}
          </label>
          <button
            type="button"
            onClick={() => setShowPwGuide(true)}
            className="kagero-hit kagero-link text-sm"
          >
            {t('おすすめの作り方')}
          </button>
        </div>

        <PassphraseGenerator
          prominent
          trigger={genTrigger}
          usedHint=""
          onUse={(phrase, scene) => {
            onChange(phrase.value)
            setDrawn({ phrase, scene })
            onWrittenDownChange(false)
            setShowPassword(true)
          }}
        />

        <PasswordInput
          id={id}
          label={label}
          value={value}
          onChange={(next) => {
            onChange(next)
            onWrittenDownChange(false)
          }}
          required
          shown={showPassword}
          onShownChange={setShowPassword}
        />

        {value.length > 0 && (
          <div className="mt-2.5 space-y-2 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/60 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="tabular-nums text-[var(--kagero-muted)]">
                {t('{0}文字', value.length)}
              </span>
              <span
                className={cn('font-semibold', strengthTextClass(strength.score, strength.ready))}
              >
                {t(strength.label)}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className={cn(
                    'h-1.5 rounded-full transition-colors duration-200',
                    strengthBarClass(strength.score, idx <= strength.score)
                  )}
                />
              ))}
            </div>
            {!isPasswordValid && (
              <p className="text-sm text-[var(--kagero-warn)]">
                {t('12文字以上で、強度が「強い」以上になるようにしてください。')}
              </p>
            )}
            {strength.warning && (
              <p className="text-sm text-[var(--kagero-warn)]">{t(strength.warning)}</p>
            )}
            {/* The meter knows no Japanese: it takes a sentence in Latin letters for random ones */}
            {isPasswordValid && value !== drawn?.phrase.value && (
              <p className="text-sm text-[var(--kagero-text)]">
                {t(
                  '自分で考えた文は、表示される強度より弱いことがあります。確実なのは「ランダムな単語で作る」です。'
                )}
              </p>
            )}
          </div>
        )}
      </div>

      {isPasswordValid && (
        <div className="space-y-2">
          <div className="rounded-xl border border-[var(--kagero-accent)]/30 bg-[var(--kagero-bg)] px-3.5 py-2.5">
            <p className="mb-1 text-sm text-[var(--kagero-muted)]">
              {t('書き写すマスターパスワード')}
            </p>
            {showPassword ? (
              <>
                <code className="block [overflow-wrap:anywhere] font-mono text-sm font-semibold tracking-wide text-[var(--kagero-accent)]">
                  {value}
                </code>
                {drawn?.phrase.value === value && (
                  <div className="mt-2 text-sm leading-relaxed">
                    <p className="text-[var(--kagero-muted)]">
                      {t('覚えるための文（マスターパスワードには入りません）')}
                    </p>
                    <p data-testid="written-scene" className="text-[var(--kagero-text)]">
                      <Scene scene={drawn.scene} words={drawn.phrase.words} />
                    </p>
                    <ScenePicture scene={drawn.scene} words={drawn.phrase.words} />
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowPassword(true)}
                className="kagero-hit kagero-link text-sm"
              >
                {t('表示して書き写す')}
              </button>
            )}
            <p className="mt-2 text-sm leading-relaxed text-[var(--kagero-muted)]">
              {t(
                'ブラウザから「パスワードを保存しますか？」と聞かれても、保存しないでください。Googleアカウントに保存されると、同期したメモと同じ場所にマスターパスワードが並びます。'
              )}
            </p>
          </div>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 p-3.5 text-sm text-[var(--kagero-text)]">
            <input
              type="checkbox"
              checked={writtenDown}
              onChange={(e) => onWrittenDownChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--kagero-accent)]"
            />
            <span>{t('マスターパスワードを紙に書き写しました')}</span>
          </label>
        </div>
      )}

      {showPwGuide && (
        <MasterPasswordGuideModal
          onClose={() => setShowPwGuide(false)}
          onStartGenerate={() => {
            setShowPwGuide(false)
            setGenTrigger((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}
