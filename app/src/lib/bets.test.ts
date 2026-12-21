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

import { calendarDate, newEntries, numeric } from './bets'

describe('local tracker safeguards', () => {
  it('round-trips quotes, commas, unicode and embedded newlines', () => {
    const one = bet({ desc: 'Game 1, "A"\nGame 2, ½ point', book: 'DraftKings' })
    const result = fromCsv('\uFEFF' + toCsv([one]))
    expect(result.skipped).toBe(0)
    expect(result.bets[0].desc).toBe(one.desc)
  })

  it('recognizes a backup already present without dropping intentional duplicate rows', () => {
    const row = bet({ desc: 'Sample, over' })
    const backup = fromCsv(toCsv([row, row])).bets
    expect(newEntries(backup, [row])).toHaveLength(1)
    expect(newEntries(backup, [row, row])).toHaveLength(0)
    expect(newEntries(backup, [])).toHaveLength(2)
  })

  it('rejects impossible dates, infinite stakes, blank descriptions and invalid prices', () => {
    expect(calendarDate('2024-02-29')).toBe(true)
    expect(calendarDate('2025-02-29')).toBe(false)
    const csv = ['date,desc,odds,stake,result', '2026-02-30,Text,-110,1,win', '2026-02-28,Text,-110,Infinity,loss',
      '2026-02-28,,-110,1,pending', '2026-02-28,Text,99,1,push', '2026-02-28,Text,-110,1,invalid',
      '2026-02-28,Text,−115,2,void'].join('\r\n')
    const result = fromCsv(csv)
    expect(result.skipped).toBe(5)
    expect(result.bets.map((b) => b.odds)).toEqual([-115])
    expect(numeric('1e1000')).toBeNull()
    expect(numeric('+124')).toBe(124)
  })

  it('keeps text literal in spreadsheets and restores the original description', () => {
    const row = bet({ desc: '=2+2' })
    const csv = toCsv([row])
    expect(csv).toContain("'=2+2")
    expect(fromCsv(csv).bets[0].desc).toBe(row.desc)
  })

  it('distinguishes pushes and voids and never stakes either in the ROI denominator', () => {
    const stats = betStats([bet({ result: 'push' }), bet({ result: 'void' }), bet({ result: 'loss' })])
    expect(stats).toMatchObject({ pushes: 1, voids: 1, staked: 1, losses: 1, roi: -1 })
  })
})
