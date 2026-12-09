// Month-by-month debt payoff simulation: avalanche (highest APR first) vs snowball (smallest balance first).
import type { Debt } from "../types";
import { fmtUsd } from "../format";
import { type MathTrace, monthsFrom } from "./math";

export type Strategy = "avalanche" | "snowball" | "minimums";

export type PayoffResult = {
  strategy: Strategy;
  months: number; // until every balance is zero (capped at MAX_MONTHS)
  totalInterest: number;
  totalPaid: number;
  order: { id: string; name: string; month: number }[];
  /** Total remaining balance at the end of each month, starting with month 0. */
  balances: number[];
  /** Dollars paid toward debt in each month, starting with month 1 (index 0). */
  payments: number[];
  /** Minimums + extra: the monthly debt budget while any balance remains. */
  budget: number;
  feasible: boolean; // false when payments never outpace interest
};

const MAX_MONTHS = 600;

export function simulatePayoff(debts: Debt[], extraMonthly: number, strategy: Strategy): PayoffResult {
  const live = debts.filter((d) => d.balance > 0).map((d) => ({ ...d }));
  const budget = live.reduce((s, d) => s + d.minPayment, 0) + (strategy === "minimums" ? 0 : Math.max(0, extraMonthly));
  const order: PayoffResult["order"] = [];
  const balances = [live.reduce((s, d) => s + d.balance, 0)];
  const payments: number[] = [];
  let totalInterest = 0;
  let totalPaid = 0;
  let month = 0;

  const rank = (a: Debt, b: Debt) => (strategy === "snowball" ? a.balance - b.balance || b.apr - a.apr : b.apr - a.apr || a.balance - b.balance);

  while (live.some((d) => d.balance > 0.005) && month < MAX_MONTHS) {
    month++;
    const paidBefore = totalPaid;
    for (const d of live) {
      if (d.balance <= 0) continue;
      const interest = (d.balance * d.apr) / 100 / 12;
      d.balance += interest;
      totalInterest += interest;
    }
    // minimums first, then every freed-up dollar rolls to the target debt
    let pool = budget;
    for (const d of live) {
      if (d.balance <= 0) continue;
      const pay = Math.min(d.minPayment, d.balance, pool);
      d.balance -= pay;
      pool -= pay;
      totalPaid += pay;
    }
    if (strategy !== "minimums") {
      for (const d of [...live].sort(rank)) {
        if (pool <= 0) break;
        if (d.balance <= 0) continue;
        const pay = Math.min(pool, d.balance);
        d.balance -= pay;
        pool -= pay;
        totalPaid += pay;
      }
    }
    for (const d of live) {
      if (d.balance <= 0.005 && !order.some((o) => o.id === d.id)) {
        d.balance = 0;
        order.push({ id: d.id, name: d.name, month });
      }
    }
    balances.push(live.reduce((s, d) => s + Math.max(0, d.balance), 0));
    payments.push(totalPaid - paidBefore);
  }

  return { strategy, months: month, totalInterest, totalPaid, order, balances, payments, budget, feasible: !live.some((d) => d.balance > 0.005) };
}

export type DebtComparison = {
  avalanche: PayoffResult;
  snowball: PayoffResult;
  minimums: PayoffResult;
  recommended: "avalanche" | "snowball";
  math: MathTrace;
};

export function compareStrategies(debts: Debt[], extraMonthly: number, asOf: string): DebtComparison {
  const avalanche = simulatePayoff(debts, extraMonthly, "avalanche");
  const snowball = simulatePayoff(debts, extraMonthly, "snowball");
  const minimums = simulatePayoff(debts, 0, "minimums");
  const diff = snowball.totalInterest - avalanche.totalInterest;
  // the avalanche is mathematically optimal; snowball only wins on motivation when the gap is trivial
  const sameOrder = avalanche.order.map((o) => o.id).join() === snowball.order.map((o) => o.id).join();
  const recommended = !sameOrder && diff < 50 && debts.filter((d) => d.balance > 0).length > 1 ? "snowball" : "avalanche";
  const minPay = debts.reduce((s, d) => s + d.minPayment, 0);
  return {
    avalanche,
    snowball,
    minimums,
    recommended,
    math: {
      id: "debt-strategy",
      title: "Avalanche vs snowball",
      formula: "Each month: balance × APR ÷ 12 accrues, minimums are paid, and the extra goes to the target debt (highest APR or smallest balance)",
      inputs: [
        ...debts.map((d) => ({ label: d.name, value: `${fmtUsd(d.balance)} @ ${d.apr}% · min ${fmtUsd(d.minPayment)}` })),
        { label: "Minimums total", value: `${fmtUsd(minPay)}/mo` },
        { label: "Extra toward debt", value: `${fmtUsd(extraMonthly)}/mo` },
      ],
      steps: [
        `Minimums only: ${minimums.feasible ? `${minimums.months} months, ${fmtUsd(minimums.totalInterest)} interest` : "never pays off"}`,
        `Avalanche: ${avalanche.months} months (${monthsFrom(asOf, avalanche.months)}), ${fmtUsd(avalanche.totalInterest)} interest`,
        `Snowball: ${snowball.months} months (${monthsFrom(asOf, snowball.months)}), ${fmtUsd(snowball.totalInterest)} interest`,
      ],
      result:
        debts.filter((d) => d.balance > 0).length < 2
          ? `One debt, so both orders match: ${fmtUsd(minimums.totalInterest - avalanche.totalInterest)} less interest than paying minimums`
          : sameOrder
          ? `Highest-rate debt is also the smallest, so both orders match: ${fmtUsd(minimums.totalInterest - avalanche.totalInterest)} less interest than minimums`
          : recommended === "avalanche"
          ? `Avalanche saves ${fmtUsd(diff)} more than snowball and ${fmtUsd(minimums.totalInterest - avalanche.totalInterest)} vs minimums`
          : `Costs within ${fmtUsd(Math.max(0, diff))}; snowball's early wins are worth it here`,
      impact: `Debt-free ${monthsFrom(asOf, avalanche.months)} instead of ${minimums.feasible ? monthsFrom(asOf, minimums.months) : "never"}`,
    },
  };
}
