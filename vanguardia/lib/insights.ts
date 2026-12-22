import "server-only";
import type { FinancialMetrics, InsightReport } from "./types";
import { fmtPct, fmtUsd, fmtX } from "./format";

/** Deterministic, rule-based financial health audit. Used when no API key is set (or as a fallback). */
export function ruleBasedAudit(m: FinancialMetrics): Omit<InsightReport, "source" | "metrics"> {
  const obs: InsightReport["observations"] = [];
  const actions: string[] = [];

  // Savings rate
  if (m.savingsRate >= 0.2) {
    obs.push({ title: "Savings rate is strong", severity: "positive", detail: `You kept ${fmtPct(m.savingsRate)} of ${fmtUsd(m.monthlyIncome)} inflow last month (${fmtUsd(m.freeCashFlow)} free cash flow), above the 20% benchmark.` });
  } else if (m.savingsRate >= 0.1) {
    obs.push({ title: "Savings rate is below target", severity: "watch", detail: `${fmtPct(m.savingsRate)} savings rate. Reaching 20% needs ${fmtUsd(m.monthlyIncome * 0.2 - m.freeCashFlow)}/mo less spending or more income.` });
    actions.push(`Find ${fmtUsd(m.monthlyIncome * 0.2 - m.freeCashFlow)}/mo to reach a 20% savings rate; start with ${m.topSpendCategories.find((c) => !["Housing", "Debt Payment"].includes(c.category))?.category ?? "discretionary spend"}.`);
  } else {
    obs.push({ title: "Savings rate is critically low", severity: "critical", detail: `Only ${fmtPct(m.savingsRate)} of inflow was retained (${fmtUsd(m.freeCashFlow)}).` });
    actions.push("Audit the top three discretionary categories and set hard monthly caps.");
  }

  // Budgets (last full month)
  if (m.budget.total > 0) {
    if (m.budget.over.length) {
      const worst = m.budget.over.slice(0, 3);
      const overBy = worst.reduce((s, b) => s + (b.spent - b.budget), 0);
      obs.push({
        title: `${m.budget.over.length} budget${m.budget.over.length > 1 ? "s" : ""} overspent last month`,
        severity: m.budget.spent > m.budget.total ? "critical" : "watch",
        detail: `${worst.map((b) => `${b.category} ${fmtUsd(b.spent)} vs ${fmtUsd(b.budget)}`).join("; ")}. Total spend ${fmtUsd(m.budget.spent)} against ${fmtUsd(m.budget.total)} budgeted.`,
      });
      actions.push(`Rein in ${worst[0].category} (over by ${fmtUsd(worst[0].spent - worst[0].budget)}) or raise its budget to match reality; ${fmtUsd(overBy)} total overage across the worst categories.`);
    } else {
      obs.push({ title: "Every budget held last month", severity: "positive", detail: `Spent ${fmtUsd(m.budget.spent)} of ${fmtUsd(m.budget.total)} budgeted with no category over its limit.` });
    }
  }

  // Emergency fund
  const months = m.emergencyFundMonths;
  if (months >= 6) {
    const excess = m.assets.cash - 6 * m.avgMonthlyExpenses3m;
    obs.push({ title: "Emergency fund fully covered", severity: excess > 2 * m.avgMonthlyExpenses3m ? "watch" : "positive", detail: `${months.toFixed(1)} months of expenses in cash (${fmtUsd(m.assets.cash)} vs ${fmtUsd(m.avgMonthlyExpenses3m)}/mo trailing 3-mo spend).${excess > 2 * m.avgMonthlyExpenses3m ? ` About ${fmtUsd(excess)} sits above a 6-month reserve and could be invested.` : ""}` });
    if (excess > 2 * m.avgMonthlyExpenses3m) actions.push(`Move ~${fmtUsd(excess)} of excess cash above a 6-month reserve into the brokerage account.`);
  } else if (months >= 3) {
    obs.push({ title: "Emergency fund is adequate, not deep", severity: "watch", detail: `${months.toFixed(1)} months covered. A 6-month reserve needs ${fmtUsd(6 * m.avgMonthlyExpenses3m - m.assets.cash)} more.` });
    actions.push(`Route new savings to the HYSA until cash reaches ${fmtUsd(6 * m.avgMonthlyExpenses3m)} (6 months).`);
  } else {
    obs.push({ title: "Emergency fund is thin", severity: "critical", detail: `Only ${months.toFixed(1)} months of expenses in cash.` });
    actions.push(`Prioritize building cash to ${fmtUsd(3 * m.avgMonthlyExpenses3m)} (3 months) before new investing.`);
  }

  // DTI
  if (m.dti <= 0.36) {
    obs.push({ title: "Debt-to-income within lender limits", severity: m.dti <= 0.28 ? "positive" : "watch", detail: `${fmtUsd(m.monthlyDebtService)}/mo debt service on ${fmtUsd(m.grossMonthlyIncome)} gross monthly income = ${fmtPct(m.dti)} DTI (36% is the conventional ceiling).` });
  } else {
    obs.push({ title: "Debt-to-income is elevated", severity: m.dti > 0.43 ? "critical" : "watch", detail: `${fmtPct(m.dti)} DTI exceeds the 36% guideline; lenders cap most loans at 43%.` });
    actions.push("Hold off on new leverage (including the analyzed deal) until DTI is under 36%.");
  }

  // Allocation drift
  const drift = (["cash", "equities", "realEstate"] as const).map((k) => ({ k, d: m.allocation[k] - m.targetAllocation[k] }));
  const worst = drift.reduce((a, b) => (Math.abs(b.d) > Math.abs(a.d) ? b : a));
  const label = { cash: "Cash", equities: "Equities", realEstate: "Real estate" }[worst.k];
  if (Math.abs(worst.d) >= 5) {
    const dollars = (Math.abs(worst.d) / 100) * m.assets.total;
    obs.push({ title: `${label} allocation has drifted`, severity: "watch", detail: `${label} is ${m.allocation[worst.k].toFixed(1)}% of gross assets vs a ${m.targetAllocation[worst.k]}% target (${worst.d > 0 ? "+" : ""}${worst.d.toFixed(1)} pts, ≈${fmtUsd(dollars)}).` });
    actions.push(worst.d > 0 ? `Direct new contributions away from ${label.toLowerCase()} until it is back within 5 pts of target.` : `Direct new contributions toward ${label.toLowerCase()} (≈${fmtUsd(dollars)} gap).`);
  } else {
    obs.push({ title: "Allocation is on target", severity: "positive", detail: `Every sleeve is within 5 pts of target (largest drift: ${label} ${worst.d > 0 ? "+" : ""}${worst.d.toFixed(1)} pts).` });
  }

  // Deal
  if (m.deal.dscr < 1.0) {
    obs.push({ title: "Rental deal does not cover its debt", severity: "critical", detail: `DSCR ${fmtX(m.deal.dscr)}: NOI of ${fmtUsd(m.deal.noi)} does not cover debt service. Monthly cash flow ${fmtUsd(m.deal.monthlyCashFlow)}.` });
    actions.push("Renegotiate price, raise the down payment, or pass on the modeled property; DSCR below 1.0x means you subsidize it monthly.");
  } else if (m.deal.dscr < 1.25) {
    obs.push({ title: "Rental deal is thin on coverage", severity: "watch", detail: `DSCR ${fmtX(m.deal.dscr)} is below the 1.25x most lenders require. Cap rate ${fmtPct(m.deal.capRate, 2)}, cash-on-cash ${fmtPct(m.deal.cashOnCash, 2)}.` });
  } else {
    obs.push({ title: "Rental deal pencils", severity: "positive", detail: `DSCR ${fmtX(m.deal.dscr)}, cap rate ${fmtPct(m.deal.capRate, 2)}, cash-on-cash ${fmtPct(m.deal.cashOnCash, 2)}, ${fmtUsd(m.deal.monthlyCashFlow)}/mo cash flow.` });
  }

  // Projection
  obs.push({ title: "Retirement trajectory", severity: "positive", detail: `At current inputs the portfolio reaches ${fmtUsd(m.projection.nominalEnd)} nominal / ${fmtUsd(m.projection.realEnd)} in today's dollars in ${m.projection.years} years, supporting ≈${fmtUsd(m.projection.monthlySwrReal)}/mo at a 4% withdrawal rate.` });

  const crit = obs.filter((o) => o.severity === "critical").length;
  const watch = obs.filter((o) => o.severity === "watch").length;
  const headline =
    crit > 0
      ? `${crit} critical issue${crit > 1 ? "s" : ""} need attention; net worth ${fmtUsd(m.netWorth)}.`
      : watch > 0
        ? `Solid footing with ${watch} item${watch > 1 ? "s" : ""} to tighten; net worth ${fmtUsd(m.netWorth)} at a ${fmtPct(m.savingsRate)} savings rate.`
        : `Financially healthy across every check; net worth ${fmtUsd(m.netWorth)}.`;

  return { headline, observations: obs, actions: actions.slice(0, 5) };
}
