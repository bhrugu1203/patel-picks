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
