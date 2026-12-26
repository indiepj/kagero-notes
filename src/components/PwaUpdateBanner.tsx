import { useRegisterSW } from 'virtual:pwa-register/react'
import { X } from 'lucide-react'
import { t } from '@/i18n'
import { saveBeforeUpdate } from '@/lib/beforeUpdate'
import { IconButton } from './IconButton'

let reloading = false
function reloadOnce() {
  if (reloading) return
  reloading = true
  window.location.reload()
}

export function PwaUpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker
  } = useRegisterSW({ onNeedReload: reloadOnce })

  if (!needRefresh) return null

  const update = async () => {
    if (!(await saveBeforeUpdate())) return
    // On the very first visit the library does not reload by itself once the new version is in place
    navigator.serviceWorker?.addEventListener('controllerchange', reloadOnce, { once: true })
    void updateServiceWorker(true)
  }

  return (
    // At the end of the list, clear of the buttons; an open note on a phone hides it until closed
    <div
      role="status"
      className="kagero-toast fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+6.25rem)] z-30 mx-auto flex max-w-md lg:right-auto lg:bottom-20 lg:mx-0 lg:w-[calc(clamp(340px,36vw,460px)-2rem)] items-center gap-3 px-4 py-3 text-sm"
    >
      <span className="flex-1">{t('アップデートがあります。')}</span>
      <button type="button" onClick={() => void update()} className="kagero-btn-primary">
        {t('更新')}
      </button>
      <IconButton
        icon={X}
        label={t('閉じる')}
        onClick={() => setNeedRefresh(false)}
        className="-mx-3"
      />
    </div>
  )
}
