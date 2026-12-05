// Odds math for the browser. Mirrors pp/core (Python), which is the tested source of truth; the
// unit tests in odds.test.ts check the same hand-computed values.

export function americanToDecimal(a: number): number {
  if (!Number.isFinite(a) || Math.abs(a) < 100) throw new Error(`bad American odds ${a}`)
  return a > 0 ? 1 + a / 100 : 1 + 100 / -a
}

export function decimalToAmerican(d: number): number {
  if (!Number.isFinite(d) || d <= 1) throw new Error(`bad decimal odds ${d}`)
  return d >= 2 ? (d - 1) * 100 : -100 / (d - 1)
}

export const impliedProb = (a: number): number => 1 / americanToDecimal(a)

export function probToAmerican(p: number): number {
  if (!(p > 0 && p < 1)) throw new Error(`bad probability ${p}`)
  return decimalToAmerican(1 / p)
}

/** Multiplicative no-vig probabilities for a market given every outcome's American price. */
export function devig(prices: number[]): number[] {
  const q = prices.map(impliedProb)
  const s = q.reduce((a, b) => a + b, 0)
  return q.map((x) => x / s)
}

/** Expected profit per 1 unit staked. */
export function expectedValue(p: number, american: number, pPush = 0): number {
  const d = americanToDecimal(american)
  return p * (d - 1) - Math.max(0, 1 - p - pPush)
}

/** Full-Kelly fraction of bankroll (never negative). */
export function kellyFraction(p: number, american: number, pPush = 0): number {
  const b = americanToDecimal(american) - 1
  const q = Math.max(0, 1 - p - pPush)
  if (p + q === 0) return 0
  return Math.max(0, (p * b - q) / (b * (p + q)))
}

/** Stake in units: fractional Kelly, capped, where one unit is `unitPct` of bankroll. */
export function kellyUnits(p: number, american: number, fraction = 0.25, maxFraction = 0.02, unitPct = 0.01): number {
  return Math.min(fraction * kellyFraction(p, american), maxFraction) / unitPct
}

/** Profit in units for a settled bet of `stake` units at `american` odds. */
export function profitUnits(result: 'win' | 'loss' | 'push' | 'void', american: number, stake: number): number {
  if (result === 'win') return stake * (americanToDecimal(american) - 1)
  if (result === 'loss') return -stake
  return 0
}

/** CLV from price: your decimal price times the no-vig closing probability, minus 1. */
export const clvPrice = (takenAmerican: number, closeNovig: number): number =>
  americanToDecimal(takenAmerican) * closeNovig - 1

// ---------------------------------------------------------------- negative binomial (stat distributions)
function lgamma(x: number): number {
  // Lanczos approximation, accurate to ~1e-13 for x > 0
  const g = 7
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x)
  x -= 1
  let a = c[0]
  const t = x + g + 0.5
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i)
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a)
}

/** P(X = k) for k = 0..kMax under a negative binomial with mean mu and overdispersion alpha. */
export function nbPmf(mu: number, alpha: number, kMax: number): number[] {
  const r = 1 / Math.max(alpha, 1e-4)
  const p = r / (r + mu)
  const out: number[] = []
  for (let k = 0; k <= kMax; k++) {
    out.push(Math.exp(lgamma(k + r) - lgamma(r) - lgamma(k + 1) + r * Math.log(p) + k * Math.log(1 - p)))
  }
  return out
}
