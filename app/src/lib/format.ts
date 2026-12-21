import { americanToDecimal, impliedProb } from './odds'

export type OddsFormat = 'american' | 'decimal' | 'implied'

const MINUS = '−'

export function fmtOdds(a: number | null | undefined, f: OddsFormat = 'american'): string {
  if (a == null || !Number.isFinite(a) || Math.abs(a) < 100) return '—'
  if (f === 'decimal') return americanToDecimal(a).toFixed(2)
  if (f === 'implied') return `${(impliedProb(a) * 100).toFixed(1)}%`
  const r = Math.round(a)
  return r > 0 ? `+${r}` : `${MINUS}${Math.abs(r)}`
}

export function pct(x: number | null | undefined, digits = 1): string {
  if (x == null || !Number.isFinite(x)) return '—'
  return `${(x * 100).toFixed(digits)}%`
}

export function signedPct(x: number | null | undefined, digits = 1): string {
  if (x == null || !Number.isFinite(x)) return '—'
  const v = (x * 100).toFixed(digits)
  return x > 0 ? `+${v}%` : x < 0 ? `${MINUS}${v.slice(1)}%` : `${v}%`
}

/** Edge in percentage points (0.061 -> "+6.1"). */
export function pts(x: number | null | undefined, digits = 1): string {
  if (x == null || !Number.isFinite(x)) return '—'
  const v = Math.abs(x * 100).toFixed(digits)
  return x > 0 ? `+${v}` : x < 0 ? `${MINUS}${v}` : v
}

export function units(x: number | null | undefined, digits = 1): string {
  if (x == null || !Number.isFinite(x)) return '—'
  const v = Math.abs(x).toFixed(digits)
  return x > 0 ? `+${v}u` : x < 0 ? `${MINUS}${v}u` : `${v}u`
}

export function signed(x: number | null | undefined, digits = 1): string {
  if (x == null || !Number.isFinite(x)) return '—'
  const v = Math.abs(x).toFixed(digits)
  return x > 0 ? `+${v}` : x < 0 ? `${MINUS}${v}` : v
}

export function num(x: number | null | undefined, digits = 1): string {
  if (x == null || !Number.isFinite(x)) return '—'
  return Number.isInteger(x) && digits <= 1 ? String(x) : x.toFixed(digits)
}

export const line = (x: number | null | undefined): string => (x == null ? '—' : String(x))

export const spread = (x: number | null | undefined): string =>
  x == null ? '—' : x === 0 ? 'PK' : x > 0 ? `+${x}` : `${MINUS}${Math.abs(x)}`

const ET = 'America/New_York'

export function timeET(iso: string | null | undefined): string {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('en-US', { timeZone: ET, hour: 'numeric', minute: '2-digit' })
}

export function dayLabel(day: string | null | undefined, today = todayET()): string {
  if (!day) return ''
  if (day === today) return 'Today'
  const t = new Date(`${today}T12:00:00Z`)
  const d = new Date(`${day}T12:00:00Z`)
  const diff = Math.round((d.getTime() - t.getTime()) / 86400000)
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

export function longDate(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC',
  })
}

export function todayET(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: ET })
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return ''
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000)
  if (s < 90) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}

export const sideLabel = (side: string) => (side === 'over' ? 'Over' : side === 'under' ? 'Under' : side)

export const posNeg = (x: number | null | undefined) =>
  x == null || !Number.isFinite(x) || x === 0 ? '' : x > 0 ? 'text-pos' : 'text-neg'

export const BOOK_ABBR: Record<string, string> = {
  DraftKings: 'DK', FanDuel: 'FD', BetMGM: 'MGM', Caesars: 'CZR', BetRivers: 'BR', Fanatics: 'FAN', Kalshi: 'KAL',
  draftkings: 'DK', fanduel: 'FD', betmgm: 'MGM', williamhill_us: 'CZR', betrivers: 'BR', fanatics: 'FAN',
}
export const bookAbbr = (b: string | null | undefined) => (b ? BOOK_ABBR[b] ?? b.slice(0, 3).toUpperCase() : '—')

export const LEAGUE_NAME: Record<string, string> = {
  nfl: 'NFL', ncaaf: 'NCAAF', nba: 'NBA', wnba: 'WNBA', ncaab: 'NCAAB', mlb: 'MLB', nhl: 'NHL', mls: 'MLS',
}

export function evTone(ev: number | null) {
  if (!ev) return 'text-muted'
  if (ev < 0) return 'text-neg'
  return ev < 0.03 || ev > 0.06 ? 'text-warn' : 'text-pos'
}
