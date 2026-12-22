import { describe, expect, it } from 'vitest'
import { buildTier, comboDecimal, comboEV, MAX_LEG_EV, TIERS, type Leg } from './parlayEngine'
import { buildRisky, RISKY_TIERS } from './parlayTiers'

const now = new Date('2026-12-01T15:00:00Z')
const tomorrow = new Date('2026-12-02T17:00:00Z') // Wed Dec 2 midday: the same date in ET and UTC (CI)

function leg(i: number, ev: number, price: number): Leg {
  const dec = price > 0 ? 1 + price / 100 : 1 + 100 / -price
  return {
    id: `l${i}`, league: 'nba', player: `P${i}`, playerId: `p${i}`, team: 'T', teamId: `t${i}`, opp: 'O',
    gameId: `g${i}`, stat: 'pts', label: 'Points', side: 'over', book: 'DraftKings', line: 20.5, proj: 22,
    p: (1 + ev) / dec, price, ev, pros: [], venue: 'books', gameDate: tomorrow,
  }
}

// 12 favourites and 6 plus-money underdogs at believable 1-5% edges, all in different games
const legs = [
  ...Array.from({ length: 12 }, (_, i) => leg(i, 0.01 + (i % 5) * 0.01, -130 + (i % 3) * 10)),
  ...Array.from({ length: 6 }, (_, i) => leg(20 + i, 0.02 + (i % 4) * 0.01, 110 + i * 10)),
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

describe('parlay safety rules', () => {
  it('leaves out legs more than 6% from the market', () => {
    const big = Array.from({ length: 8 }, (_, i) => leg(40 + i, 0.15, -120))
    const ok = Array.from({ length: 4 }, (_, i) => leg(60 + i, 0.03, -150))
    const s = buildTier(TIERS[2], [...big, ...ok], [], null)
    expect(s.length).toBe(4)
    for (const l of s) expect(l.ev!).toBeLessThanOrEqual(MAX_LEG_EV)
  })

  it('shows nothing rather than a negative-EV parlay', () => {
    const weak = Array.from({ length: 6 }, (_, i) => leg(80 + i, -0.009, -300))
    const s = buildTier(TIERS[0], weak, [], null)
    if (s.length) expect(comboEV(s, null)!).toBeGreaterThanOrEqual(0)
    expect(buildTier(TIERS[1], weak, [], null)).toEqual([]) // SOLID needs +EV legs
  })
})

import { displayTickets, ticketPool } from './parlayTiers'

describe('displayed sportsbook tickets', () => {
  const fixtures = Array.from({ length: 5 }, (_, i) => leg(i, 0.035, -180))
  const display = (list: Leg[]) => displayTickets(ticketPool(list, 'tomorrow', 'mix', now), TIERS, null)
  it('suppresses a mixed-book ticket even if its product EV looks good', () => {
    expect(display([fixtures[0], { ...fixtures[1], book: 'FanDuel' }]).flat()).toHaveLength(0)
  })
  it('never uses multiple prices from the same game', () => {
    expect(display(fixtures.map((l) => ({ ...l, gameId: 'same' }))).flat()).toHaveLength(0)
    expect(display(fixtures).map((s) => s.length)).toEqual([2, 3, 4])
  })
  it('rejects unsupported books, invalid prices, zero, unknown, negative and excessive EV', () => {
    const invalid = [
      { ...fixtures[0], book: 'Unverified' }, { ...fixtures[0], price: 0 }, { ...fixtures[0], price: null },
      { ...fixtures[0], ev: null }, leg(30, 0, -110), leg(31, -0.005, -110), leg(32, 0.061, -110),
      { ...fixtures[0], p: 0.2 }, { ...fixtures[0], venue: 'kalshi' as const },
    ]
    expect(ticketPool(invalid, 'tomorrow', 'mix', now)).toEqual([])
  })
  it('uses the Eastern date, including after midnight UTC and on DST weekends', () => {
    const today = new Date('2026-11-01T05:59:00Z')
    const late = { ...fixtures[0], gameDate: new Date('2026-11-02T04:30:00Z') }
    const tomorrow = { ...fixtures[1], gameDate: new Date('2026-11-02T05:01:00Z') }
    const imminent = { ...fixtures[2], gameDate: new Date(today.getTime() + 600000) }
    expect(ticketPool([late, tomorrow, imminent], 'today', 'mix', today)).toEqual([late])
    expect(ticketPool([late, tomorrow], 'tomorrow', 'mix', today)).toEqual([tomorrow])
  })
})
