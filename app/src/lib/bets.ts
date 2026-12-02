// Personal bet tracker: stored only in this browser (localStorage), with CSV import/export.
import { useSyncExternalStore } from 'react'
import { americanToDecimal, devig, impliedProb, profitUnits } from './odds'

export type BetResult = 'pending' | 'win' | 'loss' | 'push' | 'void'

export interface Bet {
  id: string
  date: string // yyyy-mm-dd (ET)
  league: string
  desc: string // e.g. "Jalen Brunson over 26.5 points"
  market: string
  book: string
  odds: number // American
  stake: number // units
  closeOdds: number | null // closing price on the same side, same line
  closeOppOdds: number | null // closing price on the other side (for no-vig CLV)
  result: BetResult
  modelP: number | null
  source: 'pick' | 'manual' | 'csv'
}

const KEY = 'pp.bets'
const listeners = new Set<() => void>()

function load(): Bet[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

let bets: Bet[] = typeof localStorage === 'undefined' ? [] : load()

function save(next: Bet[]) {
  bets = next
  try {
    localStorage.setItem(KEY, JSON.stringify(bets))
  } catch {
    /* storage full or private mode */
  }
  listeners.forEach((l) => l())
}

export const getBets = () => bets
export const addBet = (b: Omit<Bet, 'id'>) => save([{ ...b, id: crypto.randomUUID() }, ...bets])
export const updateBet = (id: string, patch: Partial<Bet>) => save(bets.map((b) => (b.id === id ? { ...b, ...patch } : b)))
export const removeBet = (id: string) => save(bets.filter((b) => b.id !== id))
export const replaceBets = (next: Bet[]) => save(next)

export function useBets(): Bet[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => bets,
  )
}

/** CLV for one bet, as a share: price-based against the no-vig close when both closing sides are known,
 *  else against the raw closing implied probability. Null without a closing price. */
export function betClv(b: Bet): number | null {
  if (b.closeOdds == null) return null
  try {
    const pClose = b.closeOppOdds != null ? devig([b.closeOdds, b.closeOppOdds])[0] : impliedProb(b.closeOdds)
    return americanToDecimal(b.odds) * pClose - 1
  } catch {
    return null
  }
}

export interface BetStats {
  n: number
  settled: number
  pending: number
  wins: number
  losses: number
  pushes: number
  staked: number
  profit: number
  roi: number | null
  winRate: number | null
  avgClv: number | null
  clvBeat: number | null
  maxDrawdown: number
  longestWin: number
  longestLoss: number
  current: { kind: 'W' | 'L' | null; len: number }
  equity: { i: number; date: string; units: number }[]
}

export function betStats(list: Bet[]): BetStats {
  const settled = [...list].filter((b) => b.result !== 'pending').sort((a, b) => a.date.localeCompare(b.date))
  let profit = 0, staked = 0, peak = 0, maxDd = 0, wins = 0, losses = 0, pushes = 0
  let runKind: 'W' | 'L' | null = null, runLen = 0, longestWin = 0, longestLoss = 0
  const equity: BetStats['equity'] = [{ i: 0, date: settled[0]?.date ?? '', units: 0 }]
  settled.forEach((b, i) => {
    const pl = profitUnits(b.result as 'win' | 'loss' | 'push' | 'void', b.odds, b.stake)
    profit += pl
    if (b.result === 'win' || b.result === 'loss') staked += b.stake
    if (b.result === 'win') wins++
    else if (b.result === 'loss') losses++
    else pushes++
    peak = Math.max(peak, profit)
    maxDd = Math.max(maxDd, peak - profit)
    const k = b.result === 'win' ? 'W' : b.result === 'loss' ? 'L' : null
    if (k) {
      runLen = k === runKind ? runLen + 1 : 1
      runKind = k
      if (k === 'W') longestWin = Math.max(longestWin, runLen)
      else longestLoss = Math.max(longestLoss, runLen)
    }
    equity.push({ i: i + 1, date: b.date, units: Math.round(profit * 100) / 100 })
  })
  const clvs = list.map(betClv).filter((x): x is number => x != null)
  return {
    n: list.length,
    settled: settled.length,
    pending: list.length - settled.length,
    wins, losses, pushes, staked, profit,
    roi: staked ? profit / staked : null,
    winRate: wins + losses ? wins / (wins + losses) : null,
    avgClv: clvs.length ? clvs.reduce((a, b) => a + b, 0) / clvs.length : null,
    clvBeat: clvs.length ? clvs.filter((x) => x > 0).length / clvs.length : null,
    maxDrawdown: maxDd,
    longestWin, longestLoss,
    current: { kind: runKind, len: runLen },
    equity,
  }
}

/** Realised loss in units since `since` (yyyy-mm-dd), for loss limits. Positive number = units lost. */
export function lossSince(list: Bet[], since: string): number {
  const pl = list
    .filter((b) => b.date >= since && b.result !== 'pending')
    .reduce((s, b) => s + profitUnits(b.result as 'win' | 'loss' | 'push' | 'void', b.odds, b.stake), 0)
  return Math.max(0, -pl)
}

// ---------------------------------------------------------------- CSV
const COLS: (keyof Bet)[] = ['date', 'league', 'desc', 'market', 'book', 'odds', 'stake', 'closeOdds', 'closeOppOdds',
  'result', 'modelP']

function esc(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(list: Bet[]): string {
  return [COLS.join(','), ...list.map((b) => COLS.map((c) => esc(b[c])).join(','))].join('\n')
}

function parseLine(line: string): string[] {
  const out: string[] = []
  let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') q = false
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === ',') { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out
}

/** Parse a CSV with at least date, desc, odds, stake (and optionally the other columns). Bad rows are skipped. */
export function fromCsv(text: string): { bets: Bet[]; skipped: number } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return { bets: [], skipped: 0 }
  const head = parseLine(lines[0]).map((h) => h.trim())
  const idx = (k: string) => head.findIndex((h) => h.toLowerCase() === k.toLowerCase())
  const numOrNull = (s: string | undefined) => (s == null || s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s))
  const out: Bet[] = []
  let skipped = 0
  for (const l of lines.slice(1)) {
    const f = parseLine(l)
    const get = (k: string) => (idx(k) >= 0 ? f[idx(k)] : undefined)
    const odds = numOrNull(get('odds')), stake = numOrNull(get('stake'))
    const date = (get('date') || '').trim()
    if (odds == null || Math.abs(odds) < 100 || stake == null || stake <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      skipped++
      continue
    }
    const r = (get('result') || 'pending').trim().toLowerCase()
    out.push({
      id: crypto.randomUUID(),
      date,
      league: (get('league') || '').trim().toLowerCase(),
      desc: (get('desc') || '').trim(),
      market: (get('market') || '').trim(),
      book: (get('book') || '').trim(),
      odds, stake,
      closeOdds: numOrNull(get('closeOdds')),
      closeOppOdds: numOrNull(get('closeOppOdds')),
      result: (['win', 'loss', 'push', 'void', 'pending'].includes(r) ? r : 'pending') as BetResult,
      modelP: numOrNull(get('modelP')),
      source: 'csv',
    })
  }
  return { bets: out, skipped }
}

// ---------------------------------------------------------------- variance simulator
export interface SimBands {
  step: number
  p5: number
  p25: number
  p50: number
  p75: number
  p95: number
}

/** Monte Carlo bankroll paths for `nBets` bets of `stake` units at win chance `p` and `odds`. */
export function simulateVariance(nBets: number, p: number, odds: number, stake: number, paths = 2000, seed = 7) {
  let s = seed >>> 0
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const win = stake * (americanToDecimal(odds) - 1)
  const checkpoints = Math.min(nBets, 100)
  const every = nBets / checkpoints
  const at: number[][] = Array.from({ length: checkpoints + 1 }, () => [])
  let profitable = 0, worstDd = 0
  const dds: number[] = []
  for (let k = 0; k < paths; k++) {
    let u = 0, peak = 0, dd = 0, next = 1
    at[0].push(0)
    for (let i = 1; i <= nBets; i++) {
      u += rand() < p ? win : -stake
      peak = Math.max(peak, u)
      dd = Math.max(dd, peak - u)
      while (next <= checkpoints && i >= Math.round(next * every)) { at[next].push(u); next++ }
    }
    if (u > 0) profitable++
    dds.push(dd)
    worstDd = Math.max(worstDd, dd)
  }
  const q = (arr: number[], x: number) => {
    const a = [...arr].sort((m, n) => m - n)
    return a[Math.min(a.length - 1, Math.max(0, Math.floor(x * (a.length - 1))))]
  }
  const bands: SimBands[] = at.map((arr, i) => ({
    step: Math.round(i * every), p5: q(arr, 0.05), p25: q(arr, 0.25), p50: q(arr, 0.5), p75: q(arr, 0.75), p95: q(arr, 0.95),
  }))
  return {
    bands,
    pProfit: profitable / paths,
    expected: nBets * (p * win - (1 - p) * stake),
    medianDrawdown: q(dds, 0.5),
    p95Drawdown: q(dds, 0.95),
  }
}
