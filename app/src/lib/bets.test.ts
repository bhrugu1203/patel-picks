import { describe, expect, it } from 'vitest'
import { type Bet, betClv, betStats, fromCsv, lossSince, simulateVariance, toCsv } from './bets'

const bet = (o: Partial<Bet>): Bet => ({
  id: Math.random().toString(36), date: '2026-12-01', league: 'nba', desc: 'x', market: 'pts', book: 'DK',
  odds: -110, stake: 1, closeOdds: null, closeOppOdds: null, result: 'pending', modelP: null, source: 'manual', ...o,
})

describe('bet tracker', () => {
  it('computes record, ROI, drawdown and streaks', () => {
    const s = betStats([
      bet({ date: '2026-12-01', result: 'win', odds: 100 }),
      bet({ date: '2026-12-02', result: 'loss' }),
      bet({ date: '2026-12-03', result: 'loss' }),
      bet({ date: '2026-12-04', result: 'push' }),
      bet({ date: '2026-12-05', result: 'pending' }),
    ])
    expect([s.wins, s.losses, s.pushes, s.pending]).toEqual([1, 2, 1, 1])
    expect(s.profit).toBeCloseTo(-1, 12)
    expect(s.roi).toBeCloseTo(-1 / 3, 12)
    expect(s.maxDrawdown).toBeCloseTo(2, 12)
    expect(s.longestLoss).toBe(2)
    expect(s.equity.at(-1)?.units).toBe(-1)
  })
  it('CLV uses the no-vig close when both sides are known', () => {
    expect(betClv(bet({ odds: 110, closeOdds: -110, closeOppOdds: -110 }))).toBeCloseTo(0.05, 12)
    expect(betClv(bet({ odds: -110 }))).toBeNull()
  })
  it('loss limits count settled losses since a date', () => {
    const list = [bet({ date: '2026-11-30', result: 'loss', stake: 5 }), bet({ date: '2026-12-01', result: 'loss', stake: 2 })]
    expect(lossSince(list, '2026-12-01')).toBe(2)
  })
  it('round-trips CSV and skips bad rows', () => {
    const list = [bet({ desc: 'Over 220.5, "alt"', result: 'win', odds: 150, stake: 1.5 })]
    const back = fromCsv(toCsv(list) + '\nbad-date,nba,x,,,-110,1,,,win,')
    expect(back.skipped).toBe(1)
    expect(back.bets[0]).toMatchObject({ desc: 'Over 220.5, "alt"', result: 'win', odds: 150, stake: 1.5 })
  })
  it('variance simulator is centred on the expected result', () => {
    const r = simulateVariance(500, 0.55, -110, 1, 1000)
    expect(r.expected).toBeCloseTo(500 * (0.55 * (100 / 110) - 0.45), 9)
    expect(Math.abs(r.bands.at(-1)!.p50 - r.expected)).toBeLessThan(6)
    expect(r.bands[0].p50).toBe(0)
    expect(r.pProfit).toBeGreaterThan(0.6)
  })
})
