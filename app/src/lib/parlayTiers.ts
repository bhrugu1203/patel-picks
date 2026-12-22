import { buildTier, comboEV, jointP, TIERS, type Leg, type Tier } from './parlayEngine'
import { todayET } from './format'
import { bookName, gameKey, inRange, validPrice } from './markets'
import { expectedValue } from './odds'

const base = { maxCost: 1, minParlayEV: 0, minEV: 0 }

export interface RiskyTier extends Tier {
  only?: (l: Leg) => boolean
}

export const RISKY_TIERS: RiskyTier[] = [
  { ...base, name: 'RISKY', legs: 4, minP: 0.56, floorP: 0.5, valueWeight: 1,
    blurb: 'Four legs with a greater emphasis on price.' },
  { ...base, name: 'LONGSHOT', legs: 5, minP: 0.53, floorP: 0.5, valueWeight: 1.5,
    blurb: 'Five legs. All five must hit.' },
  { ...base, name: 'MOONSHOT', legs: 6, minP: 0.52, floorP: 0.48, valueWeight: 2,
    blurb: 'Six legs. Most combinations miss.' },
  { ...base, name: 'LOTTO', legs: 4, minP: 0.47, floorP: 0.42, valueWeight: 1,
    blurb: 'Four legs at plus money.',
    only: (l) => validPrice(l.price) && l.price >= 100 },
]

export const DISPLAY_TIERS: RiskyTier[] = [...TIERS, ...RISKY_TIERS]

/** Only compare prices from the same operator. All dates on the board are Eastern. */
export function ticketPool(legs: Leg[], day: 'today' | 'tomorrow', sport: string, now: Date) {
  const calendar = new Date(todayET(now) + 'T12:00:00Z')
  if (day === 'tomorrow') calendar.setUTCDate(calendar.getUTCDate() + 1)
  const target = calendar.toISOString().slice(0, 10)
  const cutoff = now.getTime() + 600000
  return legs.filter((l) => l.venue === 'books' && bookName(l.book) && validPrice(l.price) &&
    l.p > 0 && l.p < 1 && inRange(l.ev) && inRange(expectedValue(l.p, l.price)) &&
    (sport === 'mix' || l.league === sport) && l.gameDate && l.gameDate.getTime() > cutoff &&
    todayET(l.gameDate) === target)
}

/** The engine can relax its game constraint. Never display those combinations as priced tickets. */
export function displayTickets(pool: Leg[], tiers: RiskyTier[], corr: unknown, avoid: Leg[][] = []) {
  const books = new Map<string, Leg[]>()
  for (const leg of pool) {
    const book = bookName(leg.book)
    if (!book) continue
    if (!books.has(book)) books.set(book, [])
    books.get(book)!.push(leg)
  }
  const out: Leg[][] = []
  for (const t of tiers) {
    let best: Leg[] = []
    for (const group of books.values()) {
      const options = group.filter((l) => l.p >= t.floorP && (!t.only || t.only(l)))
      if (new Set(options.map((l) => gameKey(l.league, l.gameId))).size < t.legs) continue
      const candidate = buildTier(t, options, [...avoid, ...out].filter((s) => s.length), corr)
      if (candidate.length !== t.legs ||
        new Set(candidate.map((l) => gameKey(l.league, l.gameId))).size !== t.legs ||
        new Set(candidate.map((l) => l.league + '|' + l.playerId)).size !== t.legs ||
        !((comboEV(candidate, corr) ?? 0) > 0)) continue
      if (!best.length || jointP(candidate, corr) > jointP(best, corr)) best = candidate
    }
    out.push(best)
  }
  return out
}

export function buildRisky(legs: Leg[], day: 'today' | 'tomorrow', sport: 'mix' | 'nba', now: Date,
  tiers: RiskyTier[], corr: unknown, avoid: Leg[][]): Leg[][] {
  return displayTickets(ticketPool(legs, day, sport, now), tiers, corr, avoid)
}
