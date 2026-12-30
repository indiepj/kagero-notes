import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { appVersion } from './scripts/appVersion'
import { licensesPlugin } from './scripts/licensesPlugin'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/*
 * A tab in the settings that adds made-up notes. Never in the real app: only in the dev server, in
 * Cloudflare's previews of branches, and where KAGERO_TEST_TOOLS=1 asks for it.
 */
const branch = process.env.CF_PAGES_BRANCH
const wantsTestTools =
  process.env.KAGERO_TEST_TOOLS === '1' || (branch !== undefined && branch !== 'main')

export default defineConfig(({ command }) => ({
  define: {
    __TEST_TOOLS__: JSON.stringify(command === 'serve' || wantsTestTools),
    __APP_VERSION__: JSON.stringify(appVersion())
  },
  plugins: [
    react(),
    tailwindcss(),
    licensesPlugin(),
    VitePWA({
      // Never reloads by itself: PwaUpdateBanner asks, and a new version waits until then
      registerType: 'prompt',
      includeAssets: [
        'icons/favicon-32-white.png',
        'icons/favicon-16-white.png',
        'icons/apple-touch-icon-white.png',
        'icons/icon-192-white.png',
        'icons/icon-512-white.png',
        'icons/icon-maskable-512-white.png'
      ],
      manifest: {
        name: 'Kagero',
        short_name: 'Kagero',
        lang: 'ja',
        description: '秘密を書くためのメモ帳',
        theme_color: '#F0F1F1',
        background_color: '#F0F1F1',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icons/icon-192-white.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/icons/icon-512-white.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: '/icons/icon-maskable-512-white.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        importScripts: ['/key-handoff.js'],
        globIgnores: ['key-handoff.js', 'og-image.png'],
        // The first visit too is served by the worker at once, which key-handoff.js needs
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,woff2}'],
        navigateFallbackDenylist: [/^\/api\//, /^\/licenses\.txt$/]
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  build: {
    // Fonts stay files: the CSP allows them from this site only, not as data: URLs
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined)
  },
  server: {
    port: 5173,
    allowedHosts: ['.ts.net']
  },
  preview: {
    port: 4173,
    host: '127.0.0.1',
    allowedHosts: ['.ts.net']
  }
}))
