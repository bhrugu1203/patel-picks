import { describe, expect, it } from 'vitest'
import { comboDecimal, type Leg } from './parlayEngine'
import { buildRisky, RISKY_TIERS } from './parlayTiers'

const now = new Date('2026-12-01T15:00:00Z')
const tomorrow = new Date('2026-12-02T17:00:00Z') // Wed Dec 2 midday: the same date in ET and UTC (CI)

function leg(i: number, p: number, price: number): Leg {
  const dec = price > 0 ? 1 + price / 100 : 1 + 100 / -price
  return {
    id: `l${i}`, league: 'nba', player: `P${i}`, playerId: `p${i}`, team: 'T', teamId: `t${i}`, opp: 'O',
    gameId: `g${i}`, stat: 'pts', label: 'Points', side: 'over', book: 'DraftKings', line: 20.5, proj: 22, p,
    price, ev: p * dec - 1, pros: [], venue: 'books', gameDate: tomorrow,
  }
}

// 12 favourites the model likes and 6 plus-money underdogs it likes, all in different games
const legs = [
  ...Array.from({ length: 12 }, (_, i) => leg(i, 0.6 + (i % 4) * 0.02, -130 + (i % 3) * 10)),
  ...Array.from({ length: 6 }, (_, i) => leg(20 + i, 0.5 + i * 0.01, 110 + i * 10)),
]

describe('risky parlay tiers', () => {
  const sets = buildRisky(legs, 'tomorrow', 'mix', now, RISKY_TIERS, null, [])

  it('builds every tier with the right number of legs', () => {
    expect(sets.map((s) => s.length)).toEqual(RISKY_TIERS.map((t) => t.legs))
  })

  it('pays more than the +200 ceiling of the standard tiers', () => {
    for (const s of sets) expect(comboDecimal(s)!).toBeGreaterThan(3)
  })

  it('uses only positive-EV legs, and only plus-money legs for LOTTO', () => {
    for (const s of sets) for (const l of s) expect(l.ev!).toBeGreaterThan(0)
    const lotto = sets[RISKY_TIERS.findIndex((t) => t.name === 'LOTTO')]
    for (const l of lotto) expect(l.price!).toBeGreaterThanOrEqual(100)
  })

  it('never repeats the exact same parlay', () => {
    const keys = sets.map((s) => s.map((l) => l.id).sort().join())
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('builds nothing when no games are left that day', () => {
    expect(buildRisky(legs, 'today', 'mix', now, RISKY_TIERS, null, []).every((s) => !s.length)).toBe(true)
  })
})
