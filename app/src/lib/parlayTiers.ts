// Riskier, bigger-payout parlay tiers on top of the engine's SAFE / SOLID / BOLD (kept unchanged).
// Every leg must still be a positive-EV bet by the model; the extra payout comes from more legs and from
// favouring better-priced legs (valueWeight), not from adding legs the model thinks are losers.
import { buildTier, poolFor, type Leg, type Tier } from './parlayEngine'

const base = { maxCost: 1, minParlayEV: 0, minEV: 0 }

export interface RiskyTier extends Tier {
  /** extra filter on the day's legs before building (e.g. plus-money only) */
  only?: (l: Leg) => boolean
}

export const RISKY_TIERS: RiskyTier[] = [
  { ...base, name: 'RISKY', legs: 4, minP: 0.56, floorP: 0.5, valueWeight: 1,
    blurb: 'Four legs at longer prices than BOLD, for a bigger payout.' },
  { ...base, name: 'LONGSHOT', legs: 5, minP: 0.53, floorP: 0.5, valueWeight: 1.5,
    blurb: 'Five legs. A big payout that misses most of the time.' },
  { ...base, name: 'MOONSHOT', legs: 6, minP: 0.52, floorP: 0.48, valueWeight: 2,
    blurb: 'Six legs. Expect to lose this most days.' },
  { ...base, name: 'LOTTO', legs: 4, minP: 0.47, floorP: 0.42, valueWeight: 1,
    blurb: 'Four plus-money legs only, each one an underdog the model likes.',
    only: (l) => l.price != null && l.price >= 100 && (l.ev ?? -1) > 0 },
]

export const KALSHI_RISKY: RiskyTier[] = [
  { ...base, name: 'LONGSHOT', legs: 5, minP: 0.45, floorP: 0.4, valueWeight: 1, maxCost: 0.62,
    blurb: 'Five Kalshi props at 62¢ or less, each priced below what the model thinks it is worth.' },
]

/** Build the risky tiers for one day, avoiding exact repeats of the sets already built. */
export function buildRisky(legs: Leg[], day: 'today' | 'tomorrow', sport: 'mix' | 'nba', now: Date,
  tiers: RiskyTier[], corr: unknown, avoid: Leg[][]): Leg[][] {
  const pool = poolFor(legs, day, sport, now)
  const out: Leg[][] = []
  for (const t of tiers) {
    const built = buildTier(t, t.only ? pool.filter(t.only) : pool, [...avoid, ...out].filter((s) => s.length), corr)
    out.push(built)
  }
  return out
}
