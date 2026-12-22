import { describe, expect, it } from 'vitest'
import { quote, type SlipLeg } from './slip'

const leg = (id: string, price: number | null, p: number, gameId = id): SlipLeg => ({
  id, league: 'nba', gameId, player: id, playerId: id, stat: 'pts', label: 'Points', side: 'over', line: 10.5, price, p, book: 'DraftKings',
})

describe('slip quote', () => {
  it('multiplies prices and chances', () => {
    const q = quote([leg('a', -110, 0.55), leg('b', 100, 0.52)])
    expect(q.decimal).toBeCloseTo((1 + 100 / 110) * 2, 6)
    expect(q.model).toBeCloseTo(0.55 * 0.52, 6)
    expect(q.implied).toBeCloseTo(1 / q.decimal!, 6)
    expect(q.ev).toBeCloseTo(0.55 * 0.52 * q.decimal! - 1, 6)
    expect(q.american).toBeGreaterThan(260)
    expect(q.sameGame).toBe(false)
  })
  it('has no price when a leg is unpriced, and flags same-game legs', () => {
    const q = quote([leg('a', null, 0.6, 'g1'), leg('b', -120, 0.6, 'g1')])
    expect(q.decimal).toBeNull()
    expect(q.ev).toBeNull()
    expect(q.sameGame).toBe(true)
  })
  it('is empty with no legs', () => {
    expect(quote([]).decimal).toBeNull()
  })
})

import { addLegs, clearSlip, MAX_LEGS, mergedSlip, sameQuote, staleLeg } from './slip'

describe('slip compatibility', () => {
  const a = { ...leg('1', 110, 0.5, '123'), version: 'one', start: '2026-12-20T23:00:00Z' }
  const other = leg('2', -130, 0.6, 'nba:123')
  const b = { ...other, gameId: '456' }

  it('does not imply a same-game payout even with two individual prices', () => {
    expect(quote([a, other])).toMatchObject({ sameGame: true, decimal: null, ev: null, model: null })
  })
  it('distinguishes book aliases from mixed books', () => {
    expect(quote([a, { ...b, book: 'draftkings' }]).decimal).not.toBeNull()
    expect(quote([a, { ...b, book: 'FanDuel' }])).toMatchObject({ mixedBooks: true, ev: null, american: null })
    expect(quote([{ ...a, book: 'Unknown' }]).decimal).toBeNull()
    expect(quote([{ ...a, price: -9 }]).decimal).toBeNull()
  })
  it('uses the same market across pages and replaces both outdated prices and opposite picks', () => {
    const updated = { ...a, gameId: 'nba:123', id: 'alternate' }
    expect(sameQuote(a, updated)).toBe(true)
    expect(sameQuote(a, { ...updated, price: 120 })).toBe(false)
    const under = { ...updated, side: 'under' as const }
    expect(mergedSlip([a, b], [updated, under])).toEqual([under, b])
    expect(mergedSlip([a], [{ ...a, league: 'nfl' }])).toHaveLength(2)
  })
  it('withholds estimates for expired, legacy and superseded prices', () => {
    const start = Date.parse(a.start)
    expect(staleLeg(a, start - 1, 'one')).toBe(false)
    expect(quote([a], start, 'one').decimal).toBeNull()
    expect(quote([a], start - 1, 'two').decimal).toBeNull()
    expect(quote([b], start - 1, 'one').decimal).toBeNull()
  })
  it('rejects one oversized addition as a whole', () => {
    clearSlip()
    const legs = Array.from({ length: MAX_LEGS }, (_, i) => leg(String(i), -110, 0.55))
    expect(addLegs([...legs, other])).toBe(false)
    expect(addLegs([other])).toBe(true)
    expect(addLegs(legs)).toBe(false)
    clearSlip()
  })
})
