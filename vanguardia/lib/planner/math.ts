// Shared primitives for the planning engines: the "See the math" trace and a few closed-form helpers.
// Everything in lib/planner is pure and deterministic: no I/O, no randomness, safe on client and server.
import type { RiskTolerance } from "../types";

/** One auditable calculation: what went in, the formula, the worked steps and the answer. */
export type MathTrace = {
  id: string;
  title: string;
  formula: string;
  inputs: { label: string; value: string }[];
  steps: string[];
  result: string;
  /** Long-run consequence, e.g. "+$18,400 net worth in 10 years". */
  impact?: string;
};

export type Severity = "positive" | "watch" | "critical";

/**
 * Long-run nominal return assumed for a diversified, low-cost index portfolio at each risk level.
 * Deliberately conservative versus historical US equity returns; shown as an input in every trace that uses it.
 */
export const EXPECTED_RETURN: Record<RiskTolerance, number> = { conservative: 5, balanced: 6.5, growth: 7.5 };

/** Future value of a lump sum after `years` at an annual rate (%), compounded monthly. */
export function fvLump(pv: number, annualPct: number, years: number): number {
  return pv * Math.pow(1 + annualPct / 100 / 12, years * 12);
}

/** Future value of an end-of-month contribution stream. */
export function fvMonthly(pmt: number, annualPct: number, years: number): number {
  const r = annualPct / 100 / 12;
  const n = years * 12;
  if (r === 0) return pmt * n;
  return pmt * ((Math.pow(1 + r, n) - 1) / r);
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Add whole months to an ISO date (YYYY-MM-DD) and return "Mon YYYY". */
export function monthsFrom(iso: string, months: number): string {
  const [y, m] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** Remaining balance of an amortizing loan after `paid` monthly payments. */
export function balanceAfter(principal: number, annualPct: number, termYears: number, paid: number): number {
  if (principal <= 0) return 0;
  const n = termYears * 12;
  const k = Math.min(paid, n);
  const r = annualPct / 100 / 12;
  if (r === 0) return principal * (1 - k / n);
  const pmt = (principal * r) / (1 - Math.pow(1 + r, -n));
  return principal * Math.pow(1 + r, k) - (pmt * (Math.pow(1 + r, k) - 1)) / r;
}
