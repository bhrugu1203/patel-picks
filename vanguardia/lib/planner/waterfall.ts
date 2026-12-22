// "Next Best Dollar": a fixed, fiduciary priority order for surplus cash. Each step states how much of the
// monthly surplus (and of an optional lump sum) it takes, why it ranks where it does, and the math.
// No product is ever named: steps say "low-cost index fund" or "high-yield savings", never a provider.
import type { AdvisorSettings, Goal } from "../types";
import { fmtPct, fmtUsd } from "../format";
import type { Baseline } from "./baseline";
import { compareStrategies, type DebtComparison } from "./debt";
import { EXPECTED_RETURN, type MathTrace, fvMonthly } from "./math";
import { LIMITS, estimateTaxes, type TaxResult } from "./tax";

export const HIGH_INTEREST_APR = 8;

export type StepStatus = "done" | "active" | "queued";
export type WaterfallStep = {
  id: string;
  rank: number;
  title: string;
  status: StepStatus;
  monthly: number; // dollars of the monthly surplus routed here
  lump: number; // dollars of the lump sum routed here
  remaining: number; // total dollars still needed to complete the step (Infinity for open-ended)
  why: string;
  math: MathTrace;
};

export type WaterfallResult = {
  surplus: number;
  lump: number;
  expectedReturn: number;
  emergencyTargetMonths: number;
  starterTarget: number;
  fullTarget: number;
  tax: TaxResult;
  debt: DebtComparison | null;
  steps: WaterfallStep[];
  next: WaterfallStep | null;
};

/** Months of essential spending to hold, from the intake answers. */
export function emergencyMonths(a: AdvisorSettings): number {
  const base = a.incomeStability === "stable" ? 3 : a.incomeStability === "variable" ? 6 : 9;
  return base + (a.dependents > 0 ? 1 : 0);
}

export function taxFor(b: Baseline, a: AdvisorSettings): TaxResult {
  const pretax401k = Math.min(LIMITS.employee401k, (b.grossAnnualIncome * a.contrib401kPct) / 100);
  return estimateTaxes({
    gross: b.grossAnnualIncome,
    status: a.filingStatus,
    dependents: a.dependents,
    pretax401k,
    pretaxHsa: a.hsaEligible ? a.hsaYtd : 0,
    stateRate: a.stateTaxRate,
    periods: 26,
  });
}

export function buildWaterfall(b: Baseline, a: AdvisorSettings, goals: Goal[], lumpSum = 0): WaterfallResult {
  const r = EXPECTED_RETURN[a.riskTolerance];
  const tax = taxFor(b, a);
  const months = emergencyMonths(a);
  const ess = b.essential.total;
  const starterTarget = Math.max(1000, Math.round(ess));
  const fullTarget = Math.round(ess * months);
  let monthlyLeft = Math.max(0, b.surplus);
  let lumpLeft = Math.max(0, lumpSum);
  let cash = b.liquidCash;
  const steps: WaterfallStep[] = [];

  /** Route money to a step: lump first (it is available today), then the monthly surplus up to a cap. */
  const take = (need: number, monthlyCap: number, lumpOk = true) => {
    const lump = lumpOk ? Math.min(lumpLeft, need) : 0;
    lumpLeft -= lump;
    const monthly = Math.min(monthlyLeft, monthlyCap, Math.max(0, need - lump));
    monthlyLeft -= monthly;
    return { lump, monthly };
  };
  const push = (s: Omit<WaterfallStep, "rank" | "status"> & { done: boolean }) => {
    const { done, ...rest } = s;
    steps.push({ ...rest, rank: steps.length + 1, status: done ? "done" : rest.monthly + rest.lump > 0 ? "active" : "queued" });
  };

  // 1. Starter emergency fund: one month of essentials (at least $1,000) before anything else
  {
    const gap = Math.max(0, starterTarget - cash);
    const t = take(gap, gap);
    cash += t.lump;
    push({
      id: "starter-ef",
      title: "Starter emergency fund",
      done: gap === 0,
      remaining: gap,
      ...t,
      why: gap === 0 ? `Cash of ${fmtUsd(b.liquidCash)} already covers one month of essentials.` : `Keeps one surprise bill from landing on a credit card at ~${HIGH_INTEREST_APR}%+ APR.`,
      math: {
        id: "starter-ef",
        title: "Starter emergency fund target",
        formula: "Target = max($1,000, 1 × monthly essential spending)",
        inputs: [
          { label: "Essential spending", value: `${fmtUsd(ess)}/mo` },
          { label: "Liquid cash", value: fmtUsd(b.liquidCash) },
        ],
        steps: [`max(${fmtUsd(1000)}, ${fmtUsd(ess)}) = ${fmtUsd(starterTarget)}`, `Gap = ${fmtUsd(starterTarget)} − ${fmtUsd(b.liquidCash)} = ${fmtUsd(gap)}`],
        result: gap === 0 ? "Funded" : `${fmtUsd(gap)} to go`,
      },
    });
  }

  // 2. Employer match: an instant 100%-ish return; payroll-only so the lump sum cannot fund it
  {
    const salary = b.grossAnnualIncome;
    const shortPct = Math.max(0, a.employerMatchLimitPct - a.contrib401kPct);
    const needMonthly = (salary * shortPct) / 100 / 12;
    const freeMonthly = needMonthly * (a.employerMatchPct / 100);
    // a pre-tax dollar only costs (1 − marginal) of take-home
    const netCost = needMonthly * (1 - tax.marginalCombined);
    const t = take(netCost, netCost, false);
    const fv10 = fvMonthly(needMonthly + freeMonthly, r, 10);
    push({
      id: "match",
      title: "Capture the full employer match",
      done: shortPct === 0,
      remaining: shortPct === 0 ? 0 : netCost,
      ...t,
      why:
        shortPct === 0
          ? `You defer ${a.contrib401kPct}%, at or above the ${a.employerMatchLimitPct}% the match requires.`
          : `Raise your 401(k) deferral from ${a.contrib401kPct}% to ${a.employerMatchLimitPct}%: ${fmtUsd(freeMonthly * 12)}/yr of free money, a ${a.employerMatchPct}% instant return.`,
      math: {
        id: "match",
        title: "Employer match capture",
        formula: "Free money = salary × (match limit − your deferral) × match rate",
        inputs: [
          { label: "Salary", value: fmtUsd(salary) },
          { label: "Your deferral", value: `${a.contrib401kPct}%` },
          { label: "Match", value: `${a.employerMatchPct}% of deferrals up to ${a.employerMatchLimitPct}% of pay` },
          { label: "Combined marginal rate", value: fmtPct(tax.marginalCombined) },
          { label: "Assumed return", value: `${r}%/yr` },
        ],
        steps: [
          `${fmtUsd(salary)} × ${shortPct}% ÷ 12 = ${fmtUsd(needMonthly)}/mo deferral`,
          `Match: ${fmtUsd(needMonthly)} × ${a.employerMatchPct}% = ${fmtUsd(freeMonthly)}/mo`,
          `Take-home cost: ${fmtUsd(needMonthly)} × (1 − ${fmtPct(tax.marginalCombined)}) = ${fmtUsd(netCost)}/mo`,
        ],
        result: shortPct === 0 ? "Fully captured" : `${fmtUsd(freeMonthly * 12)}/yr left on the table`,
        impact: shortPct === 0 ? undefined : `+${fmtUsd(fv10)} in 10 years from ${fmtUsd(needMonthly + freeMonthly)}/mo at ${r}%`,
      },
    });
  }

  // 3. High-interest debt (≥ 8% APR): beats any expected market return, guaranteed
  const high = a.debts.filter((d) => d.balance > 0 && d.apr >= HIGH_INTEREST_APR);
  let debt: DebtComparison | null = null;
  {
    const balance = high.reduce((s, d) => s + d.balance, 0);
    // compare strategies on today's balances with the surplus available at this step
    debt = high.length ? compareStrategies(high, monthlyLeft, b.asOf) : null;
    const t = take(balance, Infinity);
    const top = [...high].sort((x, y) => y.apr - x.apr)[0];
    push({
      id: "high-debt",
      title: "Pay off high-interest debt",
      done: high.length === 0,
      remaining: balance,
      ...t,
      why: high.length
        ? `${top.name} at ${top.apr}% APR is a guaranteed ${top.apr}% return on every dollar, well above the ${r}% a stock index might earn.`
        : `No debt at or above ${HIGH_INTEREST_APR}% APR.`,
      math: debt
        ? { ...debt.math, id: "high-debt" }
        : {
            id: "high-debt",
            title: "High-interest debt",
            formula: `Debts with APR ≥ ${HIGH_INTEREST_APR}%`,
            inputs: a.debts.map((d) => ({ label: d.name, value: `${d.apr}%` })),
            steps: [],
            result: "None",
          },
    });
  }

  // 4. Full emergency fund
  {
    const gap = Math.max(0, fullTarget - cash);
    const t = take(gap, gap / 6); // build it over ~6 months while later steps keep moving
    cash += t.lump;
    const runway = ess > 0 ? b.liquidCash / ess : 0;
    push({
      id: "full-ef",
      title: `Full emergency fund (${months} months)`,
      done: gap === 0,
      remaining: gap,
      ...t,
      why: `Your income is "${a.incomeStability}"${a.dependents ? ` with ${a.dependents} dependent${a.dependents > 1 ? "s" : ""}` : ""}, so hold ${months} months of essentials in high-yield savings.`,
      math: {
        id: "full-ef",
        title: "Full emergency fund target",
        formula: "Target = months × essential spending (fixed bills + baseline groceries & transport)",
        inputs: [
          ...b.essential.lines.map((l) => ({ label: `${l.category} (${l.basis})`, value: fmtUsd(l.amount) })),
          { label: "Months for your situation", value: String(months) },
          { label: "Liquid cash", value: fmtUsd(b.liquidCash) },
        ],
        steps: [`${months} × ${fmtUsd(ess)} = ${fmtUsd(fullTarget)}`, `Runway today: ${fmtUsd(b.liquidCash)} ÷ ${fmtUsd(ess)} = ${runway.toFixed(1)} months`],
        result: gap === 0 ? `Funded (${runway.toFixed(1)} months)` : `${fmtUsd(gap)} to go`,
      },
    });
  }

  // 5. HSA: deductible in, tax-free growth, tax-free out for medical
  {
    const limit = LIMITS.hsa[a.hsaCoverage];
    const room = a.hsaEligible ? Math.max(0, limit - a.hsaYtd) : 0;
    const netRoom = room * (1 - tax.marginalCombined - 0.0765);
    const t = take(netRoom, netRoom / 12);
    push({
      id: "hsa",
      title: "Max the HSA",
      done: room === 0,
      remaining: netRoom,
      ...t,
      why: a.hsaEligible ? "Triple tax advantage: deductible, grows tax-free, withdraws tax-free for medical costs. Invest it in a low-cost index fund." : "Not eligible (needs a high-deductible health plan).",
      math: {
        id: "hsa",
        title: "HSA room",
        formula: "Room = annual limit − contributed this year; take-home cost = room × (1 − marginal − FICA)",
        inputs: [
          { label: `${new Date().getFullYear()} limit (${a.hsaCoverage})`, value: fmtUsd(limit) },
          { label: "Contributed", value: fmtUsd(a.hsaYtd) },
          { label: "Tax saved per $1", value: fmtPct(tax.marginalCombined + 0.0765) },
        ],
        steps: [`${fmtUsd(limit)} − ${fmtUsd(a.hsaYtd)} = ${fmtUsd(room)}`, `Take-home cost ${fmtUsd(netRoom)} for ${fmtUsd(room)} invested`],
        result: room === 0 ? "Maxed or not eligible" : `${fmtUsd(room - netRoom)} of tax saved this year`,
      },
    });
  }

  // 6. IRA: Roth vs Traditional by marginal bracket
  {
    const [lo, hi] = LIMITS.rothPhaseOut[a.filingStatus];
    const room = Math.max(0, LIMITS.ira - a.rothIraYtd);
    const roth = tax.marginal <= 0.22;
    const split = tax.marginal === 0.24;
    const kind = tax.agi >= hi ? "Backdoor Roth IRA" : roth ? "Roth IRA" : split ? "Roth IRA (split with pre-tax 401(k))" : "Traditional (pre-tax) accounts first";
    const t = take(room, room / 12);
    push({
      id: "ira",
      title: kind,
      done: room === 0,
      remaining: room,
      ...t,
      why: roth
        ? `At a ${fmtPct(tax.marginal, 0)} federal bracket, paying tax now is cheap: Roth growth is never taxed again.`
        : split
          ? "At 24%, today's rate is close to a typical retirement rate: splitting between Roth and pre-tax hedges both ways."
          : `At ${fmtPct(tax.marginal, 0)}, deducting now likely beats a lower retirement rate: favor pre-tax 401(k) dollars.`,
      math: {
        id: "ira",
        title: "Roth vs Traditional",
        formula: "Roth if marginal ≤ 22%; split at 24%; pre-tax at 32%+. Roth eligibility phases out on MAGI.",
        inputs: [
          { label: "Federal marginal bracket", value: fmtPct(tax.marginal, 0) },
          { label: "AGI (estimate)", value: fmtUsd(tax.agi) },
          { label: "Roth phase-out", value: `${fmtUsd(lo)}–${fmtUsd(hi)}` },
          { label: "IRA limit / contributed", value: `${fmtUsd(LIMITS.ira)} / ${fmtUsd(a.rothIraYtd)}` },
        ],
        steps: [`Room = ${fmtUsd(LIMITS.ira)} − ${fmtUsd(a.rothIraYtd)} = ${fmtUsd(room)}`, `${fmtUsd(room)}/yr for 10 years at ${r}% = ${fmtUsd(fvMonthly(room / 12, r, 10))}`],
        result: room === 0 ? "Maxed this year" : `${fmtUsd(room)} of room`,
        impact: room === 0 ? undefined : `${fmtUsd(fvMonthly(room / 12, r, 10))} tax-free in 10 years`,
      },
    });
  }

  // 7. Near-term goals (high-yield cash) vs 8. long-term index investing
  {
    const goalNeed = goals.reduce((s, g) => s + Math.max(0, g.target - g.saved), 0);
    const goalMonthly = goals.reduce((s, g) => s + (g.saved < g.target ? g.monthly : 0), 0);
    const t = take(goalNeed, goalMonthly);
    push({
      id: "goals",
      title: "Near-term goals in high-yield savings",
      done: goalNeed === 0,
      remaining: goalNeed,
      ...t,
      why: "Money needed within ~3 years stays in cash: a market drop right before you need it would force selling low.",
      math: {
        id: "goals",
        title: "Near-term goal funding",
        formula: "Fund each open goal at its planned monthly amount",
        inputs: goals.map((g) => ({ label: g.name, value: `${fmtUsd(g.saved)} of ${fmtUsd(g.target)} · ${fmtUsd(g.monthly)}/mo` })),
        steps: [`Open goals need ${fmtUsd(goalNeed)}; planned ${fmtUsd(goalMonthly)}/mo`],
        result: `${fmtUsd(t.monthly)}/mo routed`,
      },
    });
  }
  {
    const monthly = monthlyLeft;
    const lump = lumpLeft;
    monthlyLeft = 0;
    lumpLeft = 0;
    const fv = fvMonthly(monthly, r, 10) + lump * Math.pow(1 + r / 100, 10);
    push({
      id: "invest",
      title: "Invest the rest in low-cost index funds",
      done: false,
      remaining: Infinity,
      monthly,
      lump,
      why: "Everything above is handled; a broad index fund at ~0.03% expense ratio keeps fees from eating returns.",
      math: {
        id: "invest",
        title: "Long-term investing",
        formula: "FV = monthly × ((1 + r/12)^(12·t) − 1) ÷ (r/12) + lump × (1 + r)^t",
        inputs: [
          { label: "Monthly", value: fmtUsd(monthly) },
          { label: "Lump sum", value: fmtUsd(lump) },
          { label: `Assumed return (${a.riskTolerance})`, value: `${r}%/yr` },
        ],
        steps: [`10 years: ${fmtUsd(fv)}`],
        result: `${fmtUsd(monthly)}/mo invested`,
        impact: monthly + lump > 0 ? `+${fmtUsd(fv)} in 10 years` : undefined,
      },
    });
  }

  return {
    surplus: Math.max(0, b.surplus),
    lump: lumpSum,
    expectedReturn: r,
    emergencyTargetMonths: months,
    starterTarget,
    fullTarget,
    tax,
    debt,
    steps,
    next: steps.find((s) => s.status === "active") ?? null,
  };
}

