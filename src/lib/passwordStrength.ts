import { useEffect, useState } from 'react'
import type { TextKey } from '@/i18n'

type Level = 0 | 1 | 2 | 3 | 4

interface PasswordStrengthResult {
  /** Of Kagero, not zxcvbn: see LEVEL_STARTS */
  score: Level
  /** To be shown through t() */
  label: TextKey
  /** To be shown through t() */
  warning: TextKey | ''
  crackTime: string
  ready: boolean
}

const EMPTY_RESULT: PasswordStrengthResult = {
  score: 0,
  label: '未入力',
  warning: '',
  crackTime: '',
  ready: true
}

/**
 * How many guesses, as a power of ten, each level begins at. zxcvbn has levels of its own, but they
 * are meant for websites that limit attempts: it calls "Sakura2024!!" strong. Whoever has the
 * stored data can guess without limit. One RTX 4090 tries about 1,700 passwords a second against
 * our Argon2id settings, so 10^12 guesses, where 強い begins, take it nearly 20 years.
 */
const LEVEL_STARTS = [6, 9, 12, 16] as const
const LEVEL_LABELS = [
  '非常に弱い',
  '弱い',
  '普通',
  '強い',
  '非常に強い'
] as const satisfies TextKey[]

const MIN_LENGTH = 12
export const ACCEPTED_LEVEL = 3

export function levelOf(guessesLog10: number): Level {
  return LEVEL_STARTS.filter((start) => guessesLog10 >= start).length as Level
}

/** The rule for every new master password */
export function isAcceptedPassword(password: string, strength: PasswordStrengthResult): boolean {
  return strength.ready && password.length >= MIN_LENGTH && strength.score >= ACCEPTED_LEVEL
}

/** zxcvbn names its warnings; these are the words for them */
const WARNINGS: Partial<Record<string, TextKey>> = {
  straightRow: 'キーボードの並びは、すぐに試されます',
  keyPattern: 'キーボードの並びは、すぐに試されます',
  simpleRepeat: '同じ文字の繰り返しは、すぐに試されます',
  extendedRepeat: '同じ文字の繰り返しは、すぐに試されます',
  sequences: 'abcや123のような順番どおりの並びは、すぐに試されます',
  recentYears: '年や日付は、すぐに試されます',
  dates: '年や日付は、すぐに試されます',
  topTen: 'よく使われているパスワードです',
  topHundred: 'よく使われているパスワードです',
  common: 'よく使われているパスワードです',
  similarToCommon: 'よく使われているパスワードに似ています',
  wordByItself: '単語ひとつだけでは、すぐに当てられます',
  namesByThemselves: '名前は、すぐに当てられます',
  commonNames: '名前は、すぐに当てられます'
}

type ZxcvbnEvaluator = (password: string) => PasswordStrengthResult

let cachedEvaluator: ZxcvbnEvaluator | null = null
let loadingPromise: Promise<ZxcvbnEvaluator> | null = null

/**
 * Lazily loads @zxcvbn-ts/core + dictionary only when a password creation/change form mounts.
 * Keeps daily unlock/dashboard bundle lean for fast mobile PWA startup.
 */
export async function loadEvaluator(): Promise<ZxcvbnEvaluator> {
  if (cachedEvaluator) return cachedEvaluator
  if (!loadingPromise) {
    loadingPromise = Promise.all([
      import('@zxcvbn-ts/core'),
      import('@zxcvbn-ts/language-common')
    ]).then(([core, common]) => {
      core.zxcvbnOptions.setOptions({
        graphs: common.adjacencyGraphs,
        dictionary: {
          ...common.dictionary
        }
      })

      const evaluator: ZxcvbnEvaluator = (password: string) => {
        if (!password) return EMPTY_RESULT
        const res = core.zxcvbn(password)
        const score = levelOf(res.guessesLog10)
        return {
          score,
          label: LEVEL_LABELS[score],
          warning: WARNINGS[res.feedback.warning ?? ''] ?? '',
          crackTime: String(res.crackTimesDisplay.offlineSlowHashing1e4PerSecond).replace(
            'ltSecond',
            'less than a second'
          ),
          ready: true
        }
      }
      cachedEvaluator = evaluator
      return evaluator
    })
  }
  return loadingPromise
}

export function usePasswordStrength(password: string): PasswordStrengthResult {
  const [evaluator, setEvaluator] = useState<ZxcvbnEvaluator | null>(() => cachedEvaluator)

  useEffect(() => {
    if (!password || evaluator) return
    let active = true
    void loadEvaluator().then((fn) => {
      if (active) setEvaluator(() => fn)
    })
    return () => {
      active = false
    }
  }, [evaluator, password])

  if (!password) return EMPTY_RESULT
  if (!evaluator) {
    return {
      ...EMPTY_RESULT,
      label: '強さを調べています…',
      ready: false
    }
  }
  return evaluator(password)
}
