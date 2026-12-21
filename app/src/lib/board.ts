import { bookName, eligiblePick, upcoming } from './markets'
import type { Pick, Slate } from './types'

export type Market = 'all' | 'value' | 'likely'
export interface DaySelection { league: string; day: string }

export function boardView(data: Slate | undefined, league: string, market: Market, minimum: number,
  positive: boolean, now: number, today: string, choice: DaySelection | null) {
  const matches = (item: { league: string }) => league === 'all' || item.league === league
  const games = (data?.games ?? []).filter((g) => matches(g) && g.day && g.day >= today)
  const eligible = (data?.picks ?? []).filter((p) => matches(p) && eligiblePick(p, now) &&
    (positive || (p.ev ?? 0) >= minimum))
  const candidates = market === 'likely'
    ? (data?.likely ?? []).filter((p) => matches(p) && upcoming(p.start, now) && !!bookName(p.book) &&
        (positive ? eligiblePick(p, now) : p.ev == null || p.ev <= 0.06))
    : market === 'value' ? eligible.filter((p) => p.grade === 'A') : eligible
  const days = new Set(games.map((g) => g.day!))
  const withPicks = new Set<string>()
  for (const p of candidates) {
    if (p.day && p.day >= today) {
      days.add(p.day)
      withPicks.add(p.day)
    }
  }
  const calendar = [...days].sort()
  const activeDay = choice?.league === league && days.has(choice.day) ? choice.day
    : calendar.find((d) => withPicks.has(d)) ?? calendar[0] ?? today
  const forDay = (p: Pick) => p.day === activeDay
  return {
    activeDay, days: calendar, picks: candidates.filter(forDay), qualifying: eligible.filter(forDay),
    games: games.filter((g) => g.day === activeDay),
  }
}
