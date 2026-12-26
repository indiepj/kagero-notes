import { Trash2 } from 'lucide-react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { t } from '@/i18n'
import { ResetDevicePanel } from '../ResetDevicePanel'
import { SettingsHeading } from './SettingsHeading'

/** Erases everything on this device */
export function ResetSettings({ onClose }: { onClose: () => void }) {
  const { resetLocalDeviceData } = useVault()
  const { showSuccess } = useToast()

  const handleResetLocalDevice = async () => {
    await resetLocalDeviceData()
    onClose()
    showSuccess(t('この端末のデータを初期化しました'), t('新しく初期設定を行ってください。'))
  }

  return (
    <section className="kagero-section space-y-4 border-[var(--kagero-warn)]/35 p-4">
      <SettingsHeading icon={Trash2} title={t('この端末のデータを初期化する')} tone="warn">
        <p className="text-sm leading-relaxed text-[var(--kagero-text)]">
          {t('端末を手放すときや、最初からやり直したいときに使います。')}
        </p>
      </SettingsHeading>

      <ResetDevicePanel inputId="safety-reset-confirm" compact onReset={handleResetLocalDevice} />
    </section>
  )
}
