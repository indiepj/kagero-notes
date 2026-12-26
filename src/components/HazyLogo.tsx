import { useRef } from 'react'
import bentLogo from '@/assets/logo/kagero.png'
import plainLogo from '@/assets/logo/kagero-plain.png'
import { HeatHaze } from './HeatHaze'

/** The baseline of the letters, as a share of the logo's height */
const LETTERS_STAND_AT = 0.69

// Unbent, as the haze does the bending here. Fetched ahead, so the first frame can already waver
const letters = new Image()
letters.src = plainLogo

/** The name behind hot air. The nearest positioned parent must be as large as the logo */
export function HazyLogo({
  still,
  rests,
  className
}: {
  /** What stands there when motion is unwanted or impossible */
  still: 'plain' | 'bent'
  rests?: boolean
  className?: string
}) {
  const ref = useRef<HTMLImageElement>(null)
  return (
    <>
      <img
        ref={ref}
        src={still === 'bent' ? bentLogo : plainLogo}
        alt="Kagero"
        width={1200}
        height={408}
        draggable={false}
        className={className}
      />
      {/* After the logo in the tree: React hands out the logo's ref first, then starts the haze */}
      {/* Reaching past the logo, so the haze has room to bend it */}
      <span className="pointer-events-none absolute -inset-5">
        <HeatHaze place={ref} picture={letters} base={LETTERS_STAND_AT} rests={rests} />
      </span>
    </>
  )
}
