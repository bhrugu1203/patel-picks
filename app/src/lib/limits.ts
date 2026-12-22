import { type Bet, lossSince, useBets } from './bets'
import { todayET } from './format'
import { onBreak, type Settings, useSettings } from './settings'
import { useNow, weekStart } from './time'

export function restriction(s: Settings, bets: Bet[], now: number) {
  if (onBreak(s, now)) return 'break'
  const today = todayET(new Date(now))
  if (s.dailyLossLimit != null && lossSince(bets, today, today) >= s.dailyLossLimit) return 'daily'
  if (s.weeklyLossLimit != null && lossSince(bets, weekStart(today), today) >= s.weeklyLossLimit) return 'weekly'
  return null
}

export function useRestriction() {
  return restriction(useSettings(), useBets(), useNow())
}
