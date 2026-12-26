/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Whether the settings offer tools for trying the app out. Set in vite.config.ts */
declare const __TEST_TOOLS__: boolean

/** When and in which commit the app last changed. Empty if unknown. See scripts/appVersion.ts */
declare const __APP_VERSION__: { date: string; commit: string }
