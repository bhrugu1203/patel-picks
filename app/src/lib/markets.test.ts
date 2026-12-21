import { describe, expect, it } from 'vitest'
import { bookName, eligiblePick, hitRate, inRange, matchesOffer, playerPath, recentValues, selectedOffer } from './markets'
import { propRows } from './props'
import type { Offer, Pick, Props } from './types'

const first: Offer = {
  book: 'DraftKings', line: 20.5, over: -110, under: -110, p_over: 0.48, p_under: 0.52, side: 'under',
  p_model_raw: 0.5, p_market: 0.5, fair_over: 108, fair_under: -108, open_line: 19.5,
}
const second = { ...first, book: 'fanduel', line: 21.5, over: 120, under: -140 }
const file: Props = {
  league: 'nba', team_meta: {}, games: [{ game_id: '123', date: '2026-12-22T02:00:00Z' }],
  players: [{ player_id: '1', game_id: '123', name: 'Example Player', team: 'A', team_id: '1', opp: 'B', opp_id: '2',
    pos: null, status: null, note: null, stats: { pts: { label: 'Points', log: [['2026-12-06', 'C', 21]], offers: [first, second] } } }],
}
const now = Date.parse('2026-12-21T05:00:00Z')

describe('market presentation', () => {
  it('carries the full quote in the player link and selects the same book, price and line', () => {
    const link = playerPath({ league: 'nba', player_id: '1', game_id: '123', stat: 'pts', side: 'under', line: 21.5, book: 'FanDuel', price: -140 })
    const url = new URL(link, 'https://example.test')
    expect(url.searchParams.get('game')).toBe('nba:123')
    expect(selectedOffer([first, second], url.searchParams)).toBe(second)
    expect(selectedOffer([first, { ...second, under: -155 }], url.searchParams)).toBeUndefined()
    expect(matchesOffer(first, 'FanDuel', 20.5, 'over', -110)).toBe(false)
  })
  it('uses the chosen book and the correct side for recent results', () => {
    expect(propRows([file], now)[0].hitL10?.hit).toBe(0)
    const row = propRows([file], now, 'FanDuel')[0]
    expect(row).toMatchObject({ side: 'under', line: 21.5, book: 'fanduel', hitL10: { hit: 1 } })
    expect(propRows([file], Date.parse(file.games[0].date))).toEqual([])
  })
  it('does not price broken or one-sided quotes', () => {
    const data = structuredClone(file)
    data.players[0].stats.pts.offers = [{ ...first, over: 0 }]
    expect(propRows([data], now)[0]).toMatchObject({ ev: null, pNv: null })
    data.players[0].stats.pts.offers = [{ ...first, book: 'Unverified' }]
    expect(propRows([data], now)).toEqual([])
  })
  it('only accepts named operators and actionable positive EV within the cap', () => {
    expect(bookName('williamhill_us')).toBe('Caesars Sportsbook')
    expect(bookName('ESPNBet')).toBeUndefined()
    expect(bookName('unknown')).toBeUndefined()
    expect([null, -1, 0, 0.03, 0.06, 0.061].map(inRange)).toEqual([false, false, false, true, true, false])
    const p = { start: file.games[0].date, book: 'draftkings', price: -110, ev: 0.03 } as Pick
    expect(eligiblePick(p, now)).toBe(true)
    expect(eligiblePick({ ...p, price: null }, now)).toBe(false)
    expect(eligiblePick({ ...p, start: null }, now)).toBe(false)
  })
  it('treats missing samples as missing, and equality as no hit on either side', () => {
    const values = recentValues([['a', 'X', 20], ['b', 'Y', 21], ['c', 'Z', null]], 2)
    expect(hitRate(values, 20, 'under')?.hit).toBe(0)
    expect(hitRate(values, 20, 'over')).toEqual({ hit: 1, n: 2, rate: 0.5 })
    expect(hitRate([], 20, 'under')).toBeNull()
  })
})
