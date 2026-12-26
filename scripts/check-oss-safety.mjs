#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCAN_HISTORY = process.argv.includes('--history')

/** @typedef {{ category: string; file: string; line?: number; reason: string; snippet?: string }} Violation */

/** @type {Violation[]} */
const violations = []

const FORBIDDEN_TRACKED_FILE_PATTERNS = [
  {
    regex: /(^|\/)\.dev\.vars$/i,
    reason: '.dev.vars（ローカル秘密情報ファイル）がGit追跡対象に含まれています'
  },
  {
    regex: /(^|\/)\.env($|\.(?!example$))/i,
    reason: '.env系シークレットファイルがGit追跡対象に含まれています'
  },
  {
    regex: /(^|\/)client_secret.*\.json$/i,
    reason: 'Google OAuth client_secret JSON がGit追跡対象に含まれています'
  },
  { regex: /\.(pem|key|p12|pfx)$/i, reason: '秘密鍵・証明書ファイルがGit追跡対象に含まれています' },
  {
    regex: /\.kagero\.json$/i,
    reason: '個人バックアップファイル（.kagero.json）がGit追跡対象に含まれています'
  }
]

const CONTENT_RULES = [
  {
    category: '秘密情報',
    regex: /GOCSPX-(?!xxxx\b)[A-Za-z0-9_-]{10,}/g,
    reason: 'Google OAuth Client Secret の実値と思われる文字列を検出しました'
  },
  {
    category: '秘密情報',
    regex: /\b\d{8,}-[A-Za-z0-9_-]{12,}\.apps\.googleusercontent\.com\b/g,
    reason: 'Google OAuth Client ID の実値と思われる文字列を検出しました'
  },
  {
    category: '秘密情報',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g,
    reason: '秘密鍵（PRIVATE KEY）ヘッダを検出しました'
  },
  {
    category: '個人情報',
    regex: /\/Users\/(?!username\b|yourname\b|<[^>]+>)[A-Za-z0-9._-]+\//g,
    reason: '個人のmacOSローカルパス（/Users/...）が含まれています'
  },
  {
    category: '個人情報',
    regex: /C:\\Users\\(?!username\b|yourname\b|<[^>]+>)[A-Za-z0-9._-]+\\/g,
    reason: '個人のWindowsローカルパス（C:\\Users\\...）が含まれています'
  },
  {
    category: '個人情報',
    regex: /\b[a-z0-9-]+\.tail[a-f0-9]{4,}\.ts\.net\b/gi,
    reason: '個人のTailscaleホスト名（*.tail*.ts.net）が含まれています'
  }
]

const CODE_HYGIENE_RULES = [
  {
    category: 'コード品質',
    regex: /\bdebugger\b/g,
    reason: 'debugger 文が残っています'
  },
  {
    category: 'コード品質',
    regex: /@ts-ignore\b/g,
    reason: '@ts-ignore は禁止です（理由付き @ts-expect-error を使うか型を修正してください）'
  }
]

const SKIP_CONTENT_FILES = new Set(['pnpm-lock.yaml', 'scripts/check-oss-safety.mjs'])
const BINARY_EXTS = /\.(png|jpg|jpeg|gif|webp|ico|woff2?|ttf|eot|zip|wasm|pdf|svg)$/i

function getTrackedFiles() {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
  return out.split('\0').filter(Boolean)
}

function scanTextLines(file, content, rules) {
  const lines = content.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    for (const rule of rules) {
      rule.regex.lastIndex = 0
      const match = rule.regex.exec(line)
      if (match) {
        violations.push({
          category: rule.category,
          file,
          line: i + 1,
          reason: rule.reason,
          snippet: line.trim().slice(0, 100)
        })
      }
    }
  }
}

function checkTrackedFiles() {
  const files = getTrackedFiles()
  for (const file of files) {
    for (const rule of FORBIDDEN_TRACKED_FILE_PATTERNS) {
      if (rule.regex.test(file)) {
        violations.push({
          category: '秘密情報ファイル',
          file,
          reason: rule.reason
        })
      }
    }

    if (SKIP_CONTENT_FILES.has(file) || BINARY_EXTS.test(file)) continue
    const absPath = resolve(ROOT, file)
    if (!existsSync(absPath) || !statSync(absPath).isFile()) continue

    const content = readFileSync(absPath, 'utf8')
    scanTextLines(file, content, CONTENT_RULES)

    if (/^(src|functions)\//.test(file) && /\.(ts|tsx|js|jsx|mjs)$/.test(file)) {
      scanTextLines(file, content, CODE_HYGIENE_RULES)
    }
  }
}

function isDisallowedCopyleft(licenseRaw) {
  if (!licenseRaw || typeof licenseRaw !== 'string') return false
  const upper = licenseRaw.toUpperCase()
  // Dual-licensed with a permissive license (e.g. "MIT OR GPL-2.0") is acceptable
  if (/\b(MIT|ISC|BSD|APACHE-2\.0|UNLICENSE|0BSD|CC0-1\.0)\b/.test(upper) && /\bOR\b/.test(upper)) {
    return false
  }
  // Flag strong copyleft (GPL / AGPL / SSPL); LGPL/MPL are weaker and noted only if needed
  return /(^|[^L])GPL\b|\bAGPL\b|\bSSPL\b/.test(upper)
}

function checkDependencyLicenses() {
  const pnpmDir = join(ROOT, 'node_modules', '.pnpm')
  if (!existsSync(pnpmDir)) return

  const checked = new Set()
  for (const entry of readdirSync(pnpmDir)) {
    const nmDir = join(pnpmDir, entry, 'node_modules')
    if (!existsSync(nmDir) || !statSync(nmDir).isDirectory()) continue

    const inspectPkgDir = (pkgDir) => {
      const pkgJsonPath = join(pkgDir, 'package.json')
      if (!existsSync(pkgJsonPath)) return
      try {
        const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'))
        const id = `${pkg.name}@${pkg.version}`
        if (checked.has(id)) return
        checked.add(id)

        const licenseStr =
          typeof pkg.license === 'string'
            ? pkg.license
            : typeof pkg.license?.type === 'string'
              ? pkg.license.type
              : ''

        if (isDisallowedCopyleft(licenseStr)) {
          violations.push({
            category: 'ライセンス',
            file: `node_modules (${id})`,
            reason: `Kageroのライセンスと両立しない、強いコピーレフトのライセンス（${licenseStr}）が検出されました`
          })
        }
      } catch {
        // Ignore malformed nested package.json
      }
    }

    for (const pkgEntry of readdirSync(nmDir)) {
      if (pkgEntry.startsWith('.')) continue
      const full = join(nmDir, pkgEntry)
      if (!statSync(full).isDirectory()) continue
      if (pkgEntry.startsWith('@')) {
        for (const scoped of readdirSync(full)) {
          inspectPkgDir(join(full, scoped))
        }
      } else {
        inspectPkgDir(full)
      }
    }
  }
}

function scanGitHistory() {
  const logOut = execFileSync(
    'git',
    [
      'log',
      '--all',
      '-p',
      '--unified=0',
      '--',
      '.',
      ':!pnpm-lock.yaml',
      ':!scripts/check-oss-safety.mjs'
    ],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  )

  let currentCommit = ''
  let currentFile = ''
  for (const line of logOut.split(/\r?\n/)) {
    if (line.startsWith('commit ')) {
      currentCommit = line.slice(7, 14)
      continue
    }
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6)
      continue
    }
    if (!line.startsWith('+') || line.startsWith('+++')) continue
    const added = line.slice(1)
    for (const rule of CONTENT_RULES) {
      rule.regex.lastIndex = 0
      if (rule.regex.test(added)) {
        violations.push({
          category: `Git履歴(${rule.category})`,
          file: `${currentCommit}:${currentFile}`,
          reason: rule.reason,
          snippet: added.trim().slice(0, 100)
        })
      }
    }
  }
}

checkTrackedFiles()
checkDependencyLicenses()
if (SCAN_HISTORY) {
  scanGitHistory()
}

if (violations.length > 0) {
  console.error('\n❌ 公開前の安全・品質チェックで NG が検出されました（push を中止します）:\n')
  for (const v of violations) {
    const loc = v.line ? `${v.file}:${v.line}` : v.file
    console.error(`  [${v.category}] ${loc}`)
    console.error(`    理由: ${v.reason}`)
    if (v.snippet) {
      console.error(`    該当: ${v.snippet}`)
    }
  }
  console.error(`\n合計 ${violations.length} 件の問題を修正してから再度 push してください。\n`)
  process.exit(1)
}

console.log(
  SCAN_HISTORY
    ? '✅ 公開前の安全・品質チェック（＋全Git履歴スキャン）通過: 問題なし'
    : '✅ 公開前の安全・品質チェック通過: 秘密情報・個人情報・ライセンス・デバッグ残骸に問題なし'
)
