// The tests read the screens in Japanese, whatever the language of the machine they run on.
// Tests of the server run without a browser, and show no text
if (typeof document !== 'undefined') {
  const { setLanguage } = await import('.')
  setLanguage('ja')
}
