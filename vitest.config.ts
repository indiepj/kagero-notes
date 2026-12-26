import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  define: { __TEST_TOOLS__: 'true', __APP_VERSION__: JSON.stringify({ date: '', commit: '' }) },
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['src/i18n/japaneseForTests.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'functions/**/*.test.ts']
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // Made by the PWA plugin, which does not run in tests
      'virtual:pwa-register/react': 'vite-plugin-pwa/dist/client/build/react.js'
    }
  }
})
