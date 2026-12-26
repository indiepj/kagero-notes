import { cn } from '@/lib/utils'
import { HazyLogo } from './HazyLogo'

/**
 * The name, set in Cormorant Garamond, wavering in hot air. `bar` sits in the bar above the list;
 * `full` is centred in its column. Where nothing may move, only the loop of the g is bent.
 */
export function Wordmark({ place, className }: { place: 'bar' | 'full'; className?: string }) {
  return (
    <span
      className={cn(
        'kagero-logo relative',
        place === 'bar' ? 'kagero-logo-bar' : 'kagero-logo-full'
      )}
    >
      <HazyLogo still="bent" rests className={className} />
    </span>
  )
}
