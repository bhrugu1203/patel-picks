import { useSyncExternalStore } from 'react'
import type { OddsFormat } from './format'

export interface Settings {
  theme: 'dark' | 'light'
  odds: OddsFormat
  evMin: number // minimum EV to show a pick (default 3%)
  kellyFraction: number // 0.25 = quarter Kelly
  maxBetPct: number // cap on any single bet, share of bankroll
  unitPct: number // one unit as a share of bankroll
  bankroll: number
  stakeMode: 'kelly' | 'flat'
  flatUnits: number
  breakUntil: string | null // ISO time; picks are hidden until then
  dailyLossLimit: number | null // units
  weeklyLossLimit: number | null // units
  league: string // 'all' or a league key
}

export const DEFAULTS: Settings = {
  theme: 'dark',
  odds: 'american',
  evMin: 0.03,
  kellyFraction: 0.25,
  maxBetPct: 0.02,
  unitPct: 0.01,
  bankroll: 1000,
  stakeMode: 'kelly',
  flatUnits: 1,
  breakUntil: null,
  dailyLossLimit: null,
  weeklyLossLimit: null,
  league: 'all',
}

const KEY = 'pp.settings'
const listeners = new Set<() => void>()

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return { ...DEFAULTS }
  }
}

let current: Settings = typeof localStorage === 'undefined' ? { ...DEFAULTS } : load()

export function getSettings(): Settings {
  return current
}

export function setSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* private mode: settings just don't persist */
  }
  if (patch.theme) document.documentElement.dataset.theme = patch.theme
  listeners.forEach((l) => l())
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

export function onBreak(s: Settings, now = Date.now()): boolean {
  return !!s.breakUntil && new Date(s.breakUntil).getTime() > now
}
