// Types for the parlay engine (parlayEngine.js, a straight copy of web/parlay/engine.js).
export interface Leg {
  id: string
  league: string
  player: string
  playerId: string
  team: string
  teamId: string
  opp: string
  gameId: string
  stat: string
  label: string
  side: 'over' | 'under'
  book: string
  line: number
  proj: number
  p: number
  price: number | null
  ev: number | null
  pros: string[]
  venue: 'books' | 'kalshi'
  cost?: number
  gameDate: Date | null
}
export interface Tier {
  name: string
  legs: number
  minP: number
  blurb: string
  valueWeight: number
  floorP: number
  maxCost: number
  minEV: number
  maxEV?: number
  minParlayEV: number
}
export interface ReadSlate {
  generated: Date
  legs: Leg[]
  teams: Record<string, { abbr: string; color: string | null }>
  logs: Record<string, Record<string, number>>
  pstats: Record<string, unknown>
  graded: Record<string, string>
  corr: unknown
}
export const MAX_LEG_EV: number
export const TIERS: Tier[]
export const KTIERS: Tier[]
export function readSlate(d: unknown): ReadSlate
export function kalshiLegs(slate: ReadSlate, markets: unknown[], calib: Record<string, [number, number]>): Leg[]
export function poolFor(legs: Leg[], day: 'today' | 'tomorrow', sport: 'mix' | 'nba', now: Date): Leg[]
export function buildTier(spec: Tier, pool: Leg[], avoid: Leg[][], corr: unknown): Leg[]
export function buildSet(legs: Leg[], day: 'today' | 'tomorrow', sport: 'mix' | 'nba', now: Date, tiers: Tier[], corr: unknown): Leg[][]
export function jointP(legs: Leg[], corr: unknown): number
export function independentP(legs: Leg[]): number
export function comboDecimal(legs: Leg[]): number | null
export function comboEV(legs: Leg[], corr: unknown): number | null
export function fitAlpha(mu: number, line: number, pOver: number): number | null
export function nbOver(mu: number, alpha: number, line: number): number
export function decimalOdds(a: number): number
