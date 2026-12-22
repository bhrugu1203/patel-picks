export interface Score {
  n: number
  brier: number
  log_loss: number
  bias: number
  bets: number
  days: number
  units: number
  roi: number | null
  lo: number | null
  hi: number | null
  mean_clv: number | null
  clv_n: number
  delta: number
  delta_interval: (number | null)[]
  sides: Partial<Record<'over' | 'under', { n: number; bias: number }>>
}
interface Comparison {
  models: Record<string, Score | null>
  market_n: number
  market_brier: number | null
  paired_brier: Record<string, number>
}
export interface LabReport {
  generated: string
  version: string
  since: string
  until: string
  captured: number
  replay: Record<string, Comparison>
  forward: Record<string, Comparison>
}
