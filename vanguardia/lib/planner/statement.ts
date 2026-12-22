// Deterministic statement checks: recurring vs one-off cash flow, fee leakage and cash-flow bottlenecks.
import { daysBetween } from "../analytics";
import { merchantKey, merchantName } from "../merchant";
import { fmtUsd } from "../format";
import type { MathTrace, Severity } from "./math";

type Row = { date: string; description: string; amount: number; category: string };

export type StatementFlag = { id: string; severity: Severity; title: string; detail: string; math: MathTrace };
export type StatementReport = {
  days: number;
  inflow: number;
  outflow: number;
  recurringOut: number;
  oneOffOut: number;
  recurringMerchants: { name: string; count: number; total: number }[];
  flags: StatementFlag[];
};

const FEE = /\b(fee|overdraft|nsf|late charge|interest charge|finance charge|foreign transaction|atm surcharge|maintenance)\b/i;

export function analyzeStatement(rows: Row[]): StatementReport {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const days = sorted.length ? Math.max(1, daysBetween(sorted[0].date, sorted[sorted.length - 1].date) + 1) : 0;
  const out = sorted.filter((r) => r.amount < 0);
  const inflow = sorted.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const outflow = out.reduce((s, r) => s - r.amount, 0);

  // recurring = the same merchant charged 2+ times at a similar amount (±25%)
  const groups = new Map<string, Row[]>();
  for (const r of out) {
    const k = merchantKey(r.description);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const recurringMerchants: StatementReport["recurringMerchants"] = [];
  let recurringOut = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const amts = g.map((r) => -r.amount).sort((a, b) => a - b);
    const mid = amts[Math.floor(amts.length / 2)];
    if (amts.every((x) => Math.abs(x - mid) <= mid * 0.25)) {
      const total = amts.reduce((s, x) => s + x, 0);
      recurringOut += total;
      recurringMerchants.push({ name: merchantName(g[0].description), count: g.length, total });
    }
  }
  recurringMerchants.sort((a, b) => b.total - a.total);

  const flags: StatementFlag[] = [];

  const fees = out.filter((r) => FEE.test(r.description));
  if (fees.length) {
    const total = fees.reduce((s, r) => s - r.amount, 0);
    const perYear = days > 0 ? (total / days) * 365 : total;
    flags.push({
      id: "fees",
      severity: total > 50 ? "critical" : "watch",
      title: `${fees.length} fee${fees.length > 1 ? "s" : ""} found`,
      detail: `${fmtUsd(total)} in bank or card fees (${fees.slice(0, 3).map((f) => merchantName(f.description)).join(", ")}).`,
      math: {
        id: "fees",
        title: "Fee leakage",
        formula: "Sum of rows matching fee / overdraft / interest-charge / foreign-transaction patterns, annualized",
        inputs: fees.slice(0, 6).map((f) => ({ label: `${f.date} ${merchantName(f.description)}`, value: fmtUsd(-f.amount) })),
        steps: [`${fmtUsd(total)} over ${days} days × 365 ÷ ${days} = ${fmtUsd(perYear)}/yr`],
        result: `≈${fmtUsd(perYear)}/yr`,
        impact: "Most are avoidable: ask for a refund, turn on low-balance alerts, or move to a no-fee account",
      },
    });
  }

  const recurringShare = outflow > 0 ? recurringOut / outflow : 0;
  if (recurringShare > 0.6 && outflow > 0) {
    flags.push({
      id: "recurring-drain",
      severity: "watch",
      title: "Recurring charges dominate",
      detail: `${Math.round(recurringShare * 100)}% of outflow repeats; only ${fmtUsd(outflow - recurringOut)} is one-off.`,
      math: {
        id: "recurring-drain",
        title: "Recurring vs one-off",
        formula: "Recurring = merchants charged 2+ times within ±25% of their median amount",
        inputs: recurringMerchants.slice(0, 6).map((m) => ({ label: `${m.name} ×${m.count}`, value: fmtUsd(m.total) })),
        steps: [`${fmtUsd(recurringOut)} ÷ ${fmtUsd(outflow)} = ${Math.round(recurringShare * 100)}%`],
        result: "High fixed-cost share leaves little room to absorb a shock",
      },
    });
  }

  // bottleneck: the 7-day window with the most net outflow vs a typical week
  if (days >= 21) {
    let worst = { start: "", net: 0 };
    for (const r of sorted) {
      const net = sorted.filter((x) => x.date >= r.date && daysBetween(r.date, x.date) < 7).reduce((s, x) => s + x.amount, 0);
      if (net < worst.net) worst = { start: r.date, net };
    }
    const avgWeek = ((inflow - outflow) / days) * 7;
    if (worst.net < 0 && -worst.net > Math.max(500, Math.abs(avgWeek) * 3)) {
      flags.push({
        id: "bottleneck",
        severity: "watch",
        title: "Cash-flow bottleneck",
        detail: `The week of ${worst.start} drained ${fmtUsd(-worst.net)}, far more than a typical week.`,
        math: {
          id: "bottleneck",
          title: "Worst 7-day window",
          formula: "Rolling 7-day sum of inflows − outflows; flag when the worst week drains > 3× a typical week (and > $500)",
          inputs: [
            { label: "Worst week", value: fmtUsd(worst.net) },
            { label: "Average week", value: fmtUsd(avgWeek) },
          ],
          steps: [],
          result: "Bills cluster before payday",
          impact: "Ask lenders to move due dates to just after payday, or hold a one-week buffer in checking",
        },
      });
    }
  }

  return { days, inflow, outflow, recurringOut, oneOffOut: outflow - recurringOut, recurringMerchants, flags };
}
