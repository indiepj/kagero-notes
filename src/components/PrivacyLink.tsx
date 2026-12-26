import { t, useLanguage } from '@/i18n'

/** public/privacy.html and privacy-en.html. In a tab of its own, so that an open vault stays open */
export function PrivacyLink({ className }: { className?: string }) {
  const file = useLanguage() === 'ja' ? '/privacy.html' : '/privacy-en.html'
  return (
    <a
      href={file}
      target="_blank"
      rel="noopener noreferrer"
      className={`kagero-link inline-flex items-center text-sm ${className ?? ''}`}
    >
      {t('プライバシーポリシー')}
    </a>
  )
}
