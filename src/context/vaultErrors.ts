import { t } from '@/i18n'

/** The old cloud data is already erased, but uploading this device's data did not finish. */
export class CloudUploadIncompleteError extends Error {
  constructor(cause?: string) {
    super(
      t(
        'Google Driveの古いデータは消しましたが、この端末のデータをまだ送り終えていません。メモはこの端末に残っています。もう一度同期すると、続きから送ります。{0}',
        cause ? t('（原因：{0}）', cause) : ''
      )
    )
    this.name = 'CloudUploadIncompleteError'
  }
}

export class VaultStaleError extends Error {
  constructor(
    message = t('途中でデータが変わったため、変更できませんでした。最初からやり直してください。')
  ) {
    super(message)
    this.name = 'VaultStaleError'
  }
}

/** The key was replaced on this device, but not yet on Google Drive */
export class RekeyCloudError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RekeyCloudError'
  }
}
