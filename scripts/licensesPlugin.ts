import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

/** Parts of the service worker, which is put together outside Vite's own bundle */
const ALSO_SHIPPED = ['workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-strategies']

interface PackageInfo {
  name: string
  version: string
  license?: string
  repository?: string | { url?: string }
}

/** The folder of the package a module belongs to, such as …/node_modules/@scope/name */
function packageFolder(moduleId: string): string | null {
  const file = moduleId.replace(/^\0/, '').split('?')[0] ?? ''
  const at = file.lastIndexOf('/node_modules/')
  if (at < 0) return null
  const root = file.slice(0, at + '/node_modules/'.length)
  const [first = '', second = ''] = file.slice(root.length).split('/')
  return root + (first.startsWith('@') ? `${first}/${second}` : first)
}

function describe(folder: string): [string, string] | null {
  const manifest = path.join(folder, 'package.json')
  if (!existsSync(manifest)) return null
  const info = JSON.parse(readFileSync(manifest, 'utf8')) as PackageInfo
  const repository = typeof info.repository === 'string' ? info.repository : info.repository?.url
  const texts = readdirSync(folder)
    .filter((name) => /^(licen[cs]e|notice|copying)/i.test(name))
    .sort()
    .map((name) => readFileSync(path.join(folder, name), 'utf8').trim())
  const title = `${info.name} ${info.version} (${info.license ?? 'see below'})`
  return [title, [title, repository, ...texts].filter(Boolean).join('\n\n')]
}

/** Writes licenses.txt: the copyright notices of everything that is shipped to the browser */
export function licensesPlugin(): Plugin {
  return {
    name: 'kagero-licenses',
    apply: 'build',
    generateBundle() {
      const folders = new Set(
        [...this.getModuleIds()].map(packageFolder).filter((folder) => folder !== null)
      )
      const pnpmStore = path.resolve('node_modules/.pnpm/node_modules')
      for (const name of ALSO_SHIPPED) folders.add(path.join(pnpmStore, name))

      const entries = new Map([...folders].map(describe).filter((entry) => entry !== null))
      const parts = [...entries].sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => text)
      const intro =
        'Kagero is made with the following software and fonts.\nThe license of Kagero itself: https://github.com/indiepj/kagero-notes/blob/main/LICENSE'
      this.emitFile({
        type: 'asset',
        fileName: 'licenses.txt',
        source: `${[intro, ...parts].join(`\n\n${'='.repeat(72)}\n\n`)}\n`
      })
    }
  }
}
