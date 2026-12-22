import { describe, expect, it } from 'vitest'
import { boardView } from './board'
import type { Game, Pick, Slate } from './types'

const now = Date.parse('2026-12-21T18:00:00Z')
const today = '2026-12-21'
const days = [21, 24, 25, 26, 27].map((n) => '2026-12-' + n)
const p = { day: days[4], league: 'nfl', book: 'DraftKings', price: -110, start: '2026-12-27T22:00:00Z', grade: 'A', ev: 0.04 } as Pick
const picks = [p, { ...p, grade: 'B', ev: 0.02 }, { ...p, ev: 0.15 }, { ...p, book: 'unverified' }]
const slate = { games: days.map((day) => ({ league: 'nfl', day } as Game)), picks,
  likely: [{ ...p, price: null, ev: null }] } as Slate

describe('daily market board', () => {
  it('makes an NFL week with its prices on the fifth date reachable', () => {
    const view = boardView(slate, 'nfl', 'all', 0.03, false, now, today, null)
    expect(view.activeDay).toBe(days[4])
    expect(view.days).toEqual(days)
    expect(view.picks).toEqual([p])
  })
  it('respects an explicitly selected date with only games and resets dates from another league', () => {
    const selected = boardView(slate, 'nfl', 'all', 0.03, false, now, today, { league: 'nfl', day: today })
    expect(selected.picks).toEqual([])
    expect(selected.games).toHaveLength(1)
    expect(boardView(slate, 'nfl', 'all', 0.03, false, now, today, { league: 'nba', day: today }).activeDay).toBe(days[4])
  })
  it('shows low positive edges only when requested, while keeping the cap and book filter', () => {
    expect(boardView(slate, 'all', 'all', 0.03, true, now, today, null).picks).toHaveLength(2)
    expect(boardView(slate, 'all', 'value', 0.03, true, now, today, null).picks).toHaveLength(1)
    expect(boardView(slate, 'all', 'likely', 0.03, true, now, today, null).picks).toHaveLength(0)
    expect(boardView(slate, 'all', 'likely', 0.03, false, now, today, null).picks).toHaveLength(1)
  })
  it('drops expired quotes without relying on another publication', () => {
    expect(boardView(slate, 'nfl', 'all', 0, true, Date.parse(p.start!), days[4], null).picks).toEqual([])
  })
})
