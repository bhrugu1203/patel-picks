import { validPrice } from './markets'
// Personal bet tracker: stored only in this browser (localStorage), with CSV import/export.
import { localStore } from './local'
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

const log = localStore<Bet[]>('pp.bets', [], (rows) => {
  if (!Array.isArray(rows) || !rows.every((row) => row && typeof row.date === 'string' &&
      typeof row.id === 'string' && Number.isFinite(row.stake) && Number.isFinite(row.odds) && Math.abs(row.odds) >= 100)) {
    throw new Error('Invalid bet log')
  }
  return rows
})

export const getBets = log.get
export const useBets = log.useValue
export const addBet = (b: Omit<Bet, 'id'>) => log.save([{ ...b, id: crypto.randomUUID() }, ...getBets()])
export const updateBet = (id: string, patch: Partial<Bet>) => log.save(getBets().map((b) => (b.id === id ? { ...b, ...patch } : b)))
export const removeBet = (id: string) => log.save(getBets().filter((b) => b.id !== id))
export const replaceBets = log.save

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
  voids: number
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
  let profit = 0, staked = 0, peak = 0, maxDd = 0, wins = 0, losses = 0, pushes = 0, voids = 0
  let runKind: 'W' | 'L' | null = null, runLen = 0, longestWin = 0, longestLoss = 0
  const equity: BetStats['equity'] = [{ i: 0, date: settled[0]?.date ?? '', units: 0 }]
  settled.forEach((b, i) => {
    const pl = profitUnits(b.result as 'win' | 'loss' | 'push' | 'void', b.odds, b.stake)
    profit += pl
    if (b.result === 'win' || b.result === 'loss') staked += b.stake
    if (b.result === 'win') wins++
    else if (b.result === 'loss') losses++
    else if (b.result === 'push') pushes++
    else voids++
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
    wins, losses, pushes, voids, staked, profit,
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
export function lossSince(list: Bet[], since: string, through?: string): number {
  const pl = list
    .filter((b) => b.date >= since && (!through || b.date <= through) && b.result !== 'pending')
    .reduce((s, b) => s + profitUnits(b.result as 'win' | 'loss' | 'push' | 'void', b.odds, b.stake), 0)
  return Math.max(0, -pl)
}

// ---------------------------------------------------------------- CSV
const COLS: (keyof Bet)[] = ['date', 'league', 'desc', 'market', 'book', 'odds', 'stake', 'closeOdds', 'closeOppOdds',
  'result', 'modelP']

function esc(v: unknown): string {
  let s = v == null ? '' : String(v)
  // Keep user-entered text literal when exported into a spreadsheet.
  if (typeof v === 'string' && /^[\t\r\n]|^\s*[=+\-@]/.test(s)) s = "'" + s
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

export function toCsv(list: Bet[]): string {
  return [COLS.join(','), ...list.map((b) => COLS.map((c) => esc(b[c])).join(','))].join('\n')
}

function csvRows(source: string) {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++
      row.push(field)
      if (row.some((x) => x.trim())) rows.push(row)
      field = ''
      row = []
    } else field += c
  }
  if (quoted) rows.push([])
  else if (row.length || field.trim()) rows.push([...row, field])
  return rows
}

export function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T12:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value + 'T')
}

export function numeric(value: string | undefined): number | null {
  const text = value?.trim().replace(/^−/, '-')
  if (!text || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

/** Require date, description, odds and stake. An invalid row never overwrites the current log. */
export function fromCsv(text: string): { bets: Bet[]; skipped: number } {
  const [head, ...rows] = csvRows(text.replace(/^\uFEFF/, ''))
  if (!head) return { bets: [], skipped: 0 }
  const columns = new Map(head.map((h, i) => [h.trim().toLowerCase(), i]))
  const out: Bet[] = []
  let skipped = 0
  for (const row of rows) {
    const get = (k: string) => (row[columns.get(k.toLowerCase()) ?? -1] ?? '').trim()
    const literal = (k: string) => get(k).replace(/^'(?=\s*[=+\-@])/, '')
    const odds = numeric(get('odds')), stake = numeric(get('stake'))
    const date = get('date'), desc = literal('desc'), result = get('result').toLowerCase() || 'pending'
    const closeOdds = numeric(get('closeOdds')), closeOppOdds = numeric(get('closeOppOdds')), modelP = numeric(get('modelP'))
    if (!validPrice(odds) || stake == null || stake <= 0 || !Number.isFinite(profitUnits('win', odds, stake)) ||
      !calendarDate(date) || !desc || !['win', 'loss', 'push', 'void', 'pending'].includes(result) ||
      (get('closeOdds') && !validPrice(closeOdds)) || (get('closeOppOdds') && !validPrice(closeOppOdds)) ||
      (get('modelP') && (modelP == null || modelP < 0 || modelP > 1))) {
      skipped++
      continue
    }
    out.push({
      id: crypto.randomUUID(), date, league: literal('league').toLowerCase(), desc, market: literal('market'),
      book: literal('book'), odds, stake, closeOdds, closeOppOdds, result: result as BetResult, modelP, source: 'csv',
    })
  }
  return { bets: out, skipped }
}

/** Match exports as a multiset. Importing the same backup twice cannot double the loss totals. */
export function newEntries(incoming: Bet[], existing: Bet[]) {
  const key = (b: Bet) => JSON.stringify(COLS.map((c) => b[c]))
  const existingCounts = new Map<string, number>()
  for (const b of existing) existingCounts.set(key(b), (existingCounts.get(key(b)) ?? 0) + 1)
  return incoming.filter((b) => {
    const k = key(b)
    const count = existingCounts.get(k) ?? 0
    if (count === 0) return true
    existingCounts.set(k, count - 1)
    return false
  })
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
  let profitable = 0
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
  }
  // All five percentiles use the same sorted sample at each checkpoint.
  for (const values of [...at, dds]) values.sort((a, b) => a - b)
  const q = (a: number[], x: number) => {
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
