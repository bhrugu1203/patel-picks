// 2026 US federal income and payroll tax, from the IRS inflation adjustments for tax year 2026
// (Rev. Proc. 2025-32) and the 2026 Social Security wage base. State tax is modeled as a flat
// rate the user supplies. This is an estimate for planning, not a filing.
import type { FilingStatus } from "../types";
import { fmtPct, fmtUsd } from "../format";
import type { MathTrace } from "./math";

export const TAX_YEAR = 2026;

type Bracket = { rate: number; upTo: number };
const INF = Number.POSITIVE_INFINITY;

export const BRACKETS: Record<FilingStatus, Bracket[]> = {
  single: [
    { rate: 0.1, upTo: 12400 },
    { rate: 0.12, upTo: 50400 },
    { rate: 0.22, upTo: 105700 },
    { rate: 0.24, upTo: 201775 },
    { rate: 0.32, upTo: 256225 },
    { rate: 0.35, upTo: 640600 },
    { rate: 0.37, upTo: INF },
  ],
  mfj: [
    { rate: 0.1, upTo: 24800 },
    { rate: 0.12, upTo: 100800 },
    { rate: 0.22, upTo: 211400 },
    { rate: 0.24, upTo: 403550 },
    { rate: 0.32, upTo: 512450 },
    { rate: 0.35, upTo: 768700 },
    { rate: 0.37, upTo: INF },
  ],
  hoh: [
    { rate: 0.1, upTo: 17700 },
    { rate: 0.12, upTo: 67450 },
    { rate: 0.22, upTo: 105700 },
    { rate: 0.24, upTo: 201750 },
    { rate: 0.32, upTo: 256200 },
    { rate: 0.35, upTo: 640600 },
    { rate: 0.37, upTo: INF },
  ],
};

export const STANDARD_DEDUCTION: Record<FilingStatus, number> = { single: 16100, mfj: 32200, hoh: 24150 };

export const LIMITS = {
  employee401k: 24500,
  ira: 7500,
  hsa: { self: 4400, family: 8750 },
  /** Roth IRA contribution phase-out ranges on modified AGI. */
  rothPhaseOut: { single: [153000, 168000], hoh: [153000, 168000], mfj: [242000, 252000] } as Record<FilingStatus, [number, number]>,
};

const SS_RATE = 0.062;
const SS_WAGE_BASE = 184500;
const MEDICARE_RATE = 0.0145;
const ADDL_MEDICARE_RATE = 0.009;
const ADDL_MEDICARE_THRESHOLD: Record<FilingStatus, number> = { single: 200000, mfj: 250000, hoh: 200000 };
const CHILD_CREDIT = 2200;
const CHILD_CREDIT_PHASEOUT: Record<FilingStatus, number> = { single: 200000, mfj: 400000, hoh: 200000 };

export const STATUS_LABEL: Record<FilingStatus, string> = { single: "Single", mfj: "Married filing jointly", hoh: "Head of household" };

export type BracketSlice = { rate: number; from: number; to: number; taxed: number; tax: number };

export function federalIncomeTax(taxable: number, status: FilingStatus): { tax: number; marginal: number; slices: BracketSlice[] } {
  let prev = 0;
  let tax = 0;
  let marginal = BRACKETS[status][0].rate;
  const slices: BracketSlice[] = [];
  for (const b of BRACKETS[status]) {
    const taxed = Math.max(0, Math.min(taxable, b.upTo) - prev);
    if (taxed > 0) {
      tax += taxed * b.rate;
      marginal = b.rate;
    }
    slices.push({ rate: b.rate, from: prev, to: b.upTo, taxed, tax: taxed * b.rate });
    prev = b.upTo;
  }
  return { tax, marginal, slices };
}

export function payrollTax(wages: number, status: FilingStatus): { socialSecurity: number; medicare: number; total: number } {
  const socialSecurity = Math.min(wages, SS_WAGE_BASE) * SS_RATE;
  const medicare = wages * MEDICARE_RATE + Math.max(0, wages - ADDL_MEDICARE_THRESHOLD[status]) * ADDL_MEDICARE_RATE;
  return { socialSecurity, medicare, total: socialSecurity + medicare };
}

export type TaxInput = {
  gross: number;
  status: FilingStatus;
  dependents: number;
  pretax401k: number;
  pretaxHsa: number;
  stateRate: number; // %
  periods: number; // paychecks per year
};

export type TaxResult = {
  agi: number;
  taxable: number;
  standardDeduction: number;
  federalBeforeCredits: number;
  childCredit: number;
  federal: number;
  marginal: number;
  effective: number;
  slices: BracketSlice[];
  fica: ReturnType<typeof payrollTax>;
  state: number;
  takeHomeAnnual: number;
  takeHomePerCheck: number;
  /** Combined marginal rate on the next pre-tax dollar: federal + state (FICA still applies to 401k deferrals). */
  marginalCombined: number;
  math: MathTrace;
};

export function estimateTaxes(i: TaxInput): TaxResult {
  // HSA through payroll (cafeteria plan) skips FICA too; 401(k) deferrals do not.
  const agi = Math.max(0, i.gross - i.pretax401k - i.pretaxHsa);
  const sd = STANDARD_DEDUCTION[i.status];
  const taxable = Math.max(0, agi - sd);
  const fed = federalIncomeTax(taxable, i.status);
  const over = Math.max(0, agi - CHILD_CREDIT_PHASEOUT[i.status]);
  const childCredit = Math.max(0, i.dependents * CHILD_CREDIT - Math.ceil(over / 1000) * 50);
  const federal = Math.max(0, fed.tax - childCredit);
  const fica = payrollTax(i.gross - i.pretaxHsa, i.status);
  const state = agi * (i.stateRate / 100);
  const takeHomeAnnual = i.gross - i.pretax401k - i.pretaxHsa - federal - fica.total - state;
  const periods = Math.max(1, i.periods);

  const math: MathTrace = {
    id: "tax",
    title: `${TAX_YEAR} take-home estimate`,
    formula: "Take-home = Gross − pre-tax deferrals − federal income tax − FICA − state tax",
    inputs: [
      { label: "Gross wages", value: fmtUsd(i.gross) },
      { label: "Filing status", value: STATUS_LABEL[i.status] },
      { label: "Pre-tax 401(k)", value: fmtUsd(i.pretax401k) },
      { label: "Pre-tax HSA", value: fmtUsd(i.pretaxHsa) },
      { label: "Standard deduction", value: fmtUsd(sd) },
      { label: "State rate", value: `${i.stateRate}%` },
    ],
    steps: [
      `AGI = ${fmtUsd(i.gross)} − ${fmtUsd(i.pretax401k)} − ${fmtUsd(i.pretaxHsa)} = ${fmtUsd(agi)}`,
      `Taxable = ${fmtUsd(agi)} − ${fmtUsd(sd)} = ${fmtUsd(taxable)}`,
      ...fed.slices.filter((s) => s.taxed > 0).map((s) => `${fmtPct(s.rate, 0)} × ${fmtUsd(s.taxed)} = ${fmtUsd(s.tax)}`),
      ...(childCredit > 0 ? [`Child tax credit −${fmtUsd(childCredit)}`] : []),
      `Federal = ${fmtUsd(federal)}; FICA = ${fmtUsd(fica.total)}; state = ${fmtUsd(state)}`,
    ],
    result: `${fmtUsd(takeHomeAnnual)}/yr take-home, ${fmtUsd(takeHomeAnnual / periods)} per paycheck`,
  };

  return {
    agi,
    taxable,
    standardDeduction: sd,
    federalBeforeCredits: fed.tax,
    childCredit,
    federal,
    marginal: fed.marginal,
    effective: i.gross > 0 ? federal / i.gross : 0,
    slices: fed.slices,
    fica,
    state,
    takeHomeAnnual,
    takeHomePerCheck: takeHomeAnnual / periods,
    marginalCombined: fed.marginal + i.stateRate / 100,
    math,
  };
}

export type WithholdingCheck = {
  expectedAnnual: number;
  withheldAnnual: number;
  gap: number; // + = over-withheld (refund), − = under-withheld (owe)
  perCheckFix: number; // add (+) or reduce (−) per paycheck to land at zero
  status: "on-track" | "over" | "under";
  math: MathTrace;
};

/** Compare federal tax actually being withheld against the estimated liability. ±$500 counts as on track. */
export function checkWithholding(expectedFederal: number, withheldPerCheck: number, periods: number): WithholdingCheck {
  const withheldAnnual = withheldPerCheck * periods;
  const gap = withheldAnnual - expectedFederal;
  const status = Math.abs(gap) <= 500 ? "on-track" : gap > 0 ? "over" : "under";
  const perCheckFix = -gap / Math.max(1, periods);
  return {
    expectedAnnual: expectedFederal,
    withheldAnnual,
    gap,
    perCheckFix,
    status,
    math: {
      id: "withholding",
      title: "Federal withholding accuracy",
      formula: "Gap = withheld per paycheck × paychecks − estimated federal liability",
      inputs: [
        { label: "Withheld per paycheck", value: fmtUsd(withheldPerCheck) },
        { label: "Paychecks per year", value: String(periods) },
        { label: "Estimated liability", value: fmtUsd(expectedFederal) },
      ],
      steps: [`${fmtUsd(withheldPerCheck)} × ${periods} = ${fmtUsd(withheldAnnual)}`, `${fmtUsd(withheldAnnual)} − ${fmtUsd(expectedFederal)} = ${gap >= 0 ? "+" : "−"}${fmtUsd(Math.abs(gap))}`],
      result:
        status === "on-track"
          ? "Within ±$500 of your estimated liability"
          : status === "over"
            ? `Over-withholding ≈${fmtUsd(gap)}/yr: an interest-free loan to the IRS`
            : `Under-withholding ≈${fmtUsd(-gap)}/yr: expect a bill (and possibly a penalty) at filing`,
      impact:
        status === "on-track"
          ? undefined
          : perCheckFix > 0
            ? `Add ${fmtUsd(perCheckFix)} per paycheck as extra withholding (Form W-4, line 4c)`
            : `Withhold ${fmtUsd(-perCheckFix)} less per paycheck (lower W-4 line 4c, or list deductions on line 4b)`,
    },
  };
}
