// Pure, deterministic financial math. No I/O, safe to import on client or server.
import type { Bucket, DealSettings, PaycheckSettings, ProjectionSettings } from "./types";

/** Standard fixed-rate mortgage payment. */
export function monthlyPayment(principal: number, annualRatePct: number, termYears: number): number {
  const n = Math.round(termYears * 12);
  if (principal <= 0 || n <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

export type AmortizationYear = {
  year: number;
  beginBalance: number;
  interest: number;
  principal: number;
  endBalance: number;
  propertyValue: number;
  equity: number;
  cashFlow: number;
  cumulativeCashFlow: number;
};

export type DealResult = {
  loanAmount: number;
  downPayment: number;
  closingCosts: number;
  cashInvested: number;
  monthlyDebtService: number;
  annualDebtService: number;
  grossScheduledIncome: number;
  vacancyLoss: number;
  effectiveGrossIncome: number;
  operatingExpenses: number;
  expenseBreakdown: { label: string; annual: number }[];
  capexReserve: number;
  noi: number;
  capRate: number;
  annualCashFlow: number;
  monthlyCashFlow: number;
  cashOnCash: number;
  dscr: number;
  breakEvenOccupancy: number;
  grm: number;
  schedule: AmortizationYear[];
};

/**
 * Underwrite a rental. NOI is computed before CapEx reserves (institutional convention);
 * CapEx is deducted below the NOI line along with debt service to get cash flow.
 */
export function analyzeDeal(d: DealSettings, years = 10): DealResult {
  const downPayment = d.price * (d.downPct / 100);
  const loanAmount = d.price - downPayment;
  const closingCosts = d.price * (d.closingPct / 100);
  const cashInvested = downPayment + closingCosts;
  const monthlyDebtService = monthlyPayment(loanAmount, d.rate, d.termYears);
  const annualDebtService = monthlyDebtService * 12;

  const grossScheduledIncome = d.rent * 12;
  const vacancyLoss = grossScheduledIncome * (d.vacancyPct / 100);
  const effectiveGrossIncome = grossScheduledIncome - vacancyLoss;

  const maintenance = grossScheduledIncome * (d.maintenancePct / 100);
  const management = effectiveGrossIncome * (d.managementPct / 100);
  const expenseBreakdown = [
    { label: "Property taxes", annual: d.taxesAnnual },
    { label: "Insurance", annual: d.insuranceAnnual },
    { label: "Maintenance", annual: maintenance },
    { label: "Management", annual: management },
  ];
  const operatingExpenses = expenseBreakdown.reduce((s, e) => s + e.annual, 0);
  const capexReserve = grossScheduledIncome * (d.capexPct / 100);
  const noi = effectiveGrossIncome - operatingExpenses;
  const annualCashFlow = noi - capexReserve - annualDebtService;

  // Amortization & equity build-up
  const r = d.rate / 100 / 12;
  let balance = loanAmount;
  let cumulative = 0;
  const schedule: AmortizationYear[] = [];
  for (let y = 1; y <= years; y++) {
    const begin = balance;
    let interest = 0;
    let principalPaid = 0;
    for (let m = 0; m < 12 && balance > 0; m++) {
      const i = balance * r;
      const p = Math.min(monthlyDebtService - i, balance);
      interest += i;
      principalPaid += p;
      balance -= p;
    }
    const propertyValue = d.price * Math.pow(1 + d.appreciationPct / 100, y);
    cumulative += annualCashFlow;
    schedule.push({
      year: y,
      beginBalance: begin,
      interest,
      principal: principalPaid,
      endBalance: Math.max(balance, 0),
      propertyValue,
      equity: propertyValue - Math.max(balance, 0),
      cashFlow: annualCashFlow,
      cumulativeCashFlow: cumulative,
    });
  }

  return {
    loanAmount,
    downPayment,
    closingCosts,
    cashInvested,
    monthlyDebtService,
    annualDebtService,
    grossScheduledIncome,
    vacancyLoss,
    effectiveGrossIncome,
    operatingExpenses,
    expenseBreakdown,
    capexReserve,
    noi,
    capRate: d.price > 0 ? noi / d.price : 0,
    annualCashFlow,
    monthlyCashFlow: annualCashFlow / 12,
    cashOnCash: cashInvested > 0 ? annualCashFlow / cashInvested : 0,
    dscr: annualDebtService > 0 ? noi / annualDebtService : Infinity,
    breakEvenOccupancy:
      grossScheduledIncome > 0
        ? (operatingExpenses - management + capexReserve + annualDebtService) / grossScheduledIncome
        : 0,
    grm: grossScheduledIncome > 0 ? d.price / grossScheduledIncome : 0,
    schedule,
  };
}

export type ProjectionPoint = {
  year: number;
  nominal: number;
  real: number;
  contributed: number;
};

/** Monthly-compounded growth with end-of-month contributions; real = nominal deflated by CPI. */
export function projectGrowth(p: ProjectionSettings): ProjectionPoint[] {
  const rm = Math.pow(1 + p.annualReturn / 100, 1 / 12) - 1;
  const years = Math.max(0, Math.round(p.years));
  let value = p.principal;
  let contributed = p.principal;
  const out: ProjectionPoint[] = [{ year: 0, nominal: value, real: value, contributed }];
  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) {
      value = value * (1 + rm) + p.monthly;
      contributed += p.monthly;
    }
    out.push({
      year: y,
      nominal: value,
      real: value / Math.pow(1 + p.inflation / 100, y),
      contributed,
    });
  }
  return out;
}

export const SAFE_WITHDRAWAL_RATE = 0.04;

export function paychecksPerYear(freq: PaycheckSettings["frequency"]): number {
  return freq === "weekly" ? 52 : 26;
}

export type BucketAllocation = Bucket & {
  perPaycheck: number;
  monthly: number;
  annual: number;
  share: number;
};

export function allocatePaycheck(s: PaycheckSettings): {
  rows: BucketAllocation[];
  allocated: number;
  unallocated: number;
  monthlyIncome: number;
  annualIncome: number;
} {
  const ppy = paychecksPerYear(s.frequency);
  const rows = s.buckets.map((b) => {
    const perPaycheck = b.mode === "pct" ? (s.amount * b.value) / 100 : b.value;
    return {
      ...b,
      perPaycheck,
      monthly: (perPaycheck * ppy) / 12,
      annual: perPaycheck * ppy,
      share: s.amount > 0 ? perPaycheck / s.amount : 0,
    };
  });
  const allocated = rows.reduce((a, r) => a + r.perPaycheck, 0);
  return {
    rows,
    allocated,
    unallocated: s.amount - allocated,
    monthlyIncome: (s.amount * ppy) / 12,
    annualIncome: s.amount * ppy,
  };
}

export function pctChange(curr: number, prev: number | null | undefined): number | null {
  if (prev === null || prev === undefined || prev === 0) return null;
  return (curr - prev) / Math.abs(prev);
}
