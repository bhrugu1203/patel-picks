import { localStore } from './local'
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

const prefs = localStore<Settings>('pp.settings', DEFAULTS, (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid preferences')
  const value = { ...DEFAULTS, ...raw }
  if (!(value.unitPct > 0 && value.unitPct <= 0.1)) value.unitPct = DEFAULTS.unitPct
  if (!(value.bankroll > 0 && Number.isFinite(value.bankroll))) value.bankroll = DEFAULTS.bankroll
  return value
}, (s) => {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = s.theme
})

export const getSettings = prefs.get
export const useSettings = prefs.useValue

export function setSettings(patch: Partial<Settings>): void {
  const s = getSettings()
  const next = { ...s, ...patch }
  if (onBreak(s) && !(Date.parse(next.breakUntil ?? '') >= Date.parse(s.breakUntil!))) {
    next.breakUntil = s.breakUntil
  }
  prefs.save(next)
}

export function onBreak(s: Settings, now = Date.now()): boolean {
  return !!s.breakUntil && new Date(s.breakUntil).getTime() > now
}
