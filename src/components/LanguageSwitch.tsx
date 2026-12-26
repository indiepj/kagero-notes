import { type LanguageChoice, setLanguage, t, useLanguage, useLanguageChoice } from '@/i18n'

/** The other language, in its own words: someone who cannot read this screen can still find it */
export function LanguageLink({ className }: { className?: string }) {
  const other = useLanguage() === 'ja' ? 'en' : 'ja'
  return (
    <button
      type="button"
      lang={other}
      onClick={() => setLanguage(other)}
      className={`kagero-link text-sm ${className ?? ''}`}
    >
      {other === 'en' ? 'English' : '日本語'}
    </button>
  )
}

export function LanguagePicker() {
  const choice = useLanguageChoice()
  const options: [LanguageChoice, string][] = [
    ['auto', t('端末に合わせる')],
    ['ja', '日本語'],
    ['en', 'English']
  ]
  return (
    <fieldset className="kagero-section p-4 sm:p-5">
      <legend className="sr-only">{t('言語')}</legend>
      {options.map(([value, label]) => (
        <label
          key={value}
          className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-[var(--kagero-border)] text-base"
        >
          <input
            type="radio"
            name="language"
            checked={choice === value}
            onChange={() => setLanguage(value)}
            className="h-4 w-4 accent-[var(--kagero-accent)]"
          />
          <span lang={value === 'auto' ? undefined : value}>{label}</span>
        </label>
      ))}
      <p className="pt-3 text-sm leading-relaxed text-[var(--kagero-muted)]">
        {t('画面に出る言葉だけが変わります。メモの中身は変わりません。')}
      </p>
    </fieldset>
  )
}
