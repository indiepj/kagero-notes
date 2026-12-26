import type { ReactNode } from 'react'
import iconEncryptOnDevice from '@/assets/feature-icons/icon-encrypt-on-device.svg'
import iconOffline from '@/assets/feature-icons/icon-offline.svg'
import iconOpenSource from '@/assets/feature-icons/icon-open-source.svg'
import iconSync from '@/assets/feature-icons/icon-sync.svg'
import { t } from '@/i18n'

/**
 * What the first screen says of Kagero: two reasons to trust it, then two of convenience. Each text
 * says how it works, then what that means for you, and they are kept about equally long.
 */
export function FeatureList() {
  return (
    <section aria-label={t('Kageroの特長')} className="kagero-section p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-6">
        <Feature icon={iconEncryptOnDevice} title={t('エンドツーエンド暗号化')}>
          {t(
            '端末の中で、あなたしか持たない暗号鍵で暗号化します。GoogleにもKageroの開発者にも読めません。'
          )}
        </Feature>
        <Feature icon={iconOpenSource} title={t('仕組みを公開している')}>
          <a
            href="https://github.com/indiepj/kagero-notes"
            target="_blank"
            rel="noopener noreferrer"
            className="kagero-hit kagero-link"
          >
            {t('ソースコード')}
          </a>
          {t('を公開しています。説明どおりか、仕組みに穴がないか、誰でも確かめられます。')}
        </Feature>
        <Feature icon={iconSync} title={t('スマホでもパソコンでも使える')}>
          {t(
            'OSも端末も問いません。暗号化してGoogle Driveと同期でき、機種変更後も続きから使えます。'
          )}
        </Feature>
        <Feature icon={iconOffline} title={t('オフラインでも使える')}>
          {t(
            '開く、探す、書くは、すべて端末の中で済みます。電波が届かない場所でも、同じように使えます。'
          )}
        </Feature>
      </div>
    </section>
  )
}

function Feature({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 sm:flex-col sm:gap-2.5">
      <span className="kagero-feature-badge">
        <img src={icon} alt="" width={60} height={60} />
      </span>
      <div className="min-w-0 space-y-1">
        <h2 className="text-sm font-semibold text-[var(--kagero-text)]">{title}</h2>
        <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">{children}</p>
      </div>
    </div>
  )
}
