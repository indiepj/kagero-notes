/**
 * Browsers inside other apps often refuse the clipboard API. The old way still works in many of
 * them, as long as it follows a press. Throws when neither does.
 */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch (error) {
    if (!copyTheOldWay(text)) throw error
  }
}

function copyTheOldWay(text: string): boolean {
  const focused = document.activeElement
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  // Out of sight, but not display: none, which cannot be selected. 16px keeps iOS from zooming in
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'
  // Inside the open dialog, if any: its focus trap would take the focus back from outside
  const parent = focused?.closest('[role="dialog"], [role="alertdialog"]') ?? document.body
  parent.append(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}
