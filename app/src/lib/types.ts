// The data contract written by `python -m pp publish` (pp/publish/site.py).

export type League = 'nfl' | 'ncaaf' | 'nba' | 'wnba' | 'ncaab' | 'mlb' | 'nhl' | 'mls'

export interface LeagueMeta {
  key: League
  name: string
  games: number
  picks: number
  modeled: boolean
  status: string | null
}

export interface Meta {
  generated: string
  board_generated: string | null
  next_refresh: string | null
  refresh_minutes: number | null
  books_enabled: boolean
  model: { name: string; note: string }
  leagues: LeagueMeta[]
}

export interface Why {
  pro: string[]
  con: string[]
}

export interface Pick {
  id: string
  league: League
  game_id: string
  player_id: string
  player: string
  team: string
  team_id: string
  opp: string
  opp_id: string
  pos: string | null
  stat: string
  label: string
  side: 'over' | 'under'
  line: number
  open_line: number | null
  book: string
  price: number | null
  p: number
  p_nv: number | null
  ev: number | null
  fair: number | null
  proj: number | null
  conf: number | null
  grade: 'A' | 'B' | 'C' | '?'
  proven: boolean
  why: Why
  hit_l10: { over: number; n: number } | null
  hit_opp: { over: number; n: number } | null
  start: string | null
  day: string | null
  status: string | null
}

export interface TeamRef {
  id: string
  name: string | null
  abbr: string | null
  short: string | null
  color: string | null
  record: string | null
}

export interface GameMarket {
  market: 'moneyline' | 'spread' | 'total'
  a: string
  b: string
  price_a: number | null
  price_b: number | null
  nv_a: number | null
  model_a: number | null
  pick: string | null
  ev: number | null
}

export interface Game {
  id: string
  league: League
  start: string | null
  day: string | null
  status: 'scheduled' | 'live' | 'final'
  score: { home: number | null; away: number | null } | null
  home: TeamRef
  away: TeamRef
  modeled: boolean
  proj: { home: number | null; away: number | null; sd_margin: number | null } | null
  win: { home_model: number | null; home_market: number | null }
  lines: {
    spread_home: number | null
    spread_home_open: number | null
    total: number | null
    total_open: number | null
    ml_home: number | null
    ml_away: number | null
  }
  markets: GameMarket[]
  summary: string[]
  script: string[]
  h2h: { date: string; home: string; away: string; score: string; ats?: string; ou?: string }[]
  ruled_out: string[]
}

export interface GameEdge {
  league: League
  home: string
  away: string
  market: string
  a: string
  b: string
  price_a: number
  price_b: number
  p_a: number
  p_model_a: number
  pick: string
  ev: number
}

export interface V1Parlay {
  name: string
  desc: string
  p: number
  price: number
  decimal: number
  ev: number
  book: string
  legs: Pick[]
}

export interface Slate {
  generated: string
  games: Game[]
  picks: Pick[]
  likely: Pick[]
  potd: Partial<Record<'all' | League, Pick>>
  game_edges: GameEdge[]
  parlays: V1Parlay[]
  proven: Record<string, number | null>
}

export interface Offer {
  p_over: number | null
  p_under: number | null
  p_model_raw: number | null
  p_market: number | null
  fair_over: number | null
  fair_under: number | null
  book: string
  line: number
  open_line: number | null
  over: number | null
  under: number | null
  side: 'over' | 'under' | null
}

export interface PlayerStat {
  label: string
  proj?: number
  median?: number
  l5?: number
  l10?: number
  season?: number
  vs_opp?: { n: number; avg: number }
  vs_key?: { name: string; n: number; avg: number }
  def_rank?: number
  def_n?: number
  def_pct?: number
  tags?: string[]
  offers: Offer[]
  log: [string, string | null, number | null][]
}

export interface PropPlayer {
  player_id: string
  game_id: string
  name: string
  team: string
  team_id: string
  opp: string
  opp_id: string
  pos: string | null
  status: string | null
  note: string | null
  stats: Record<string, PlayerStat>
}

export interface Props {
  league: League
  team_meta: Record<string, { abbr: string; short: string; color: string | null; record: string | null }>
  games: { game_id: string; date: string }[]
  players: PropPlayer[]
}

export interface Rec {
  n: number
  pending: number
  wins?: number
  losses?: number
  pushes?: number
  units?: number
  roi?: number | null
  hit?: number | null
  clv_beat?: number
}

export interface RecentPick {
  posted: string
  league: League
  player: string
  team: string
  opp: string
  label: string
  side: 'over' | 'under'
  book: string
  line: number
  price: number | null
  conf: number | null
  ev: number | null
  close_line: number | null
  close_price: number | null
  actual: number | null
  result: 'win' | 'loss' | 'push' | 'void' | null
  profit: number | null
  grade: string | null
  src: 'best' | 'play' | 'lean'
}

export interface RecordData {
  overall: Rec
  plays: Rec
  leans: Rec
  by_league: Record<string, Rec>
  by_day: (Rec & { day: string })[]
  recent: RecentPick[]
  by_grade: Record<string, Rec>
  by_side: Record<string, Rec>
  by_stat: Record<string, Rec>
  plays_by_league: Record<string, Rec>
  parlays: Rec
  parlays_by_name?: Record<string, Rec & { pred?: number | null }>
  parlay_recent: { posted: string; name: string; legs: string; price: number; p: number; result: string | null; profit: number | null }[]
  definitions: Record<string, string>
}

export interface BetBucket {
  min_ev: number
  bets: number
  hit?: number
  roi?: number
  roi_lo?: number
  roi_hi?: number
  avg_ev?: number
}

export interface LikelyBucket {
  bucket: string
  bets: number
  predicted: number
  hit: number
  roi: number
}

export type Verdict = 'edge' | 'promising' | 'calibrated' | 'no_edge' | 'insufficient' | 'assumed'

export interface HealthEntry {
  n: number
  assumed_prices?: boolean
  first_test?: string
  brier_market: number | null
  brier_raw_model: number | null
  brier_blend: number | null
  weight_on_model: number | null
  mae_line?: number
  mae_model?: number
  bets: BetBucket[]
  /** 'pregame': only bets priced before the game started (stricter); 'all': every backtest bet */
  bets_basis?: 'pregame' | 'all'
  bets_all?: BetBucket[]
  likely: LikelyBucket[]
  by_stat?: Record<string, unknown>
  verdict: Verdict
  verdict_text: string
}

export interface Health {
  updated: string | null
  games: Record<string, HealthEntry>
  props: Record<string, HealthEntry>
  live: { overall: Rec; plays: Rec; parlays: Rec; by_grade: Record<string, Rec> }
}

export interface LineMarket {
  open: { line: number | null; price: number | null } | null
  series: [string, number | null, number | null][]
  move?: number
}

export type Lines = Record<string, { markets: Partial<Record<'moneyline' | 'spread' | 'total', LineMarket>>; flags: { market: string; move: number }[] }>

export interface KalshiMarket {
  ticker: string
  league: League
  stat: string
  player: string
  line: number
  bid: number
  ask: number
}

export interface Kalshi {
  generated: string
  calibration: Record<string, [number, number]>
  markets: KalshiMarket[]
}
