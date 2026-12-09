import "server-only";
import { DEBT_SERVICE_CATEGORIES, INCOME_CATEGORIES } from "./defaults";
import { getAllSettings, listSnapshots, listTransactions } from "./db";
import { analyzeDeal, projectGrowth, SAFE_WITHDRAWAL_RATE } from "./finance";
import type { FinancialMetrics, Kpis, Snapshot, Transaction } from "./types";

type MonthAgg = { income: number; expenses: number; debtService: number; byCategory: Map<string, number> };

const ym = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
function monthOffset(offset: number): string {
  const now = new Date();
  return ym(new Date(Date.UTC(now.getFullYear(), now.getMonth() + offset, 1)));
}

function aggregate(tx: Transaction[]): Map<string, MonthAgg> {
  const m = new Map<string, MonthAgg>();
  for (const t of tx) {
    const key = t.date.slice(0, 7);
    let a = m.get(key);
    if (!a) {
      a = { income: 0, expenses: 0, debtService: 0, byCategory: new Map() };
      m.set(key, a);
    }
    if (INCOME_CATEGORIES.has(t.category) || t.amount > 0) a.income += t.amount;
    else {
      a.expenses += -t.amount;
      a.byCategory.set(t.category, (a.byCategory.get(t.category) ?? 0) - t.amount);
    }
    if (DEBT_SERVICE_CATEGORIES.has(t.category) && t.amount < 0) a.debtService += -t.amount;
  }
  return m;
}

const netWorthOf = (s: Snapshot) => s.cash + s.equities + s.realEstate - s.liabilities;

function snapshotWeeksAgo(snaps: Snapshot[], weeks: number): Snapshot | null {
  const i = snaps.length - 1 - weeks;
  return i >= 0 ? snaps[i] : null;
}

function ytd(snaps: Snapshot[]): { value: number; priorYear: number | null } {
  if (!snaps.length) return { value: 0, priorYear: null };
  const last = snaps[snaps.length - 1];
  const year = last.date.slice(0, 4);
  const prevYear = String(Number(year) - 1);
  const endPrev = [...snaps].reverse().find((s) => s.date.slice(0, 4) === prevYear);
  const endPrevPrev = [...snaps].reverse().find((s) => s.date.slice(0, 4) === String(Number(year) - 2));
  return {
    value: endPrev ? last.equityIndex / endPrev.equityIndex - 1 : 0,
    priorYear: endPrev && endPrevPrev ? endPrev.equityIndex / endPrevPrev.equityIndex - 1 : null,
  };
}

export function computeAll(): { kpis: Kpis; metrics: FinancialMetrics; snapshots: Snapshot[] } {
  const snaps = listSnapshots();
  const tx = listTransactions();
  const settings = getAllSettings();
  const months = aggregate(tx);

  const lastFull = monthOffset(-1);
  const prior = monthOffset(-2);
  const yearAgo = monthOffset(-13);
  const empty: MonthAgg = { income: 0, expenses: 0, debtService: 0, byCategory: new Map() };
  const cur = months.get(lastFull) ?? empty;
  const prev = months.get(prior);
  const ya = months.get(yearAgo);

  const fcf = cur.income - cur.expenses;
  const sr = cur.income > 0 ? fcf / cur.income : 0;
  const srOf = (a?: MonthAgg) => (a && a.income > 0 ? (a.income - a.expenses) / a.income : null);

  const grossMonthly = settings.profile.grossAnnualIncome / 12 + rentalGross(tx, lastFull);
  const dti = grossMonthly > 0 ? cur.debtService / grossMonthly : 0;
  const prevGross = settings.profile.grossAnnualIncome / 12 + rentalGross(tx, prior);
  const prevDti = prev && prevGross > 0 ? prev.debtService / prevGross : null;

  const last = snaps[snaps.length - 1];
  const nw = last ? netWorthOf(last) : 0;
  const nwM = snapshotWeeksAgo(snaps, 4);
  const nwY = snapshotWeeksAgo(snaps, 52);

  const kpis: Kpis = {
    netWorth: {
      value: nw,
      mom: nwM ? (nw - netWorthOf(nwM)) / Math.abs(netWorthOf(nwM)) : null,
      yoy: nwY ? (nw - netWorthOf(nwY)) / Math.abs(netWorthOf(nwY)) : null,
    },
    freeCashFlow: {
      value: fcf,
      month: lastFull,
      mom: prev ? fcf - (prev.income - prev.expenses) : null,
      yoy: ya ? fcf - (ya.income - ya.expenses) : null,
    },
    // savings-rate and DTI deltas are percentage-point differences
    savingsRate: { value: sr, mom: srOf(prev) !== null ? sr - (srOf(prev) as number) : null, yoy: srOf(ya) !== null ? sr - (srOf(ya) as number) : null },
    ytdReturn: ytd(snaps),
    dti: { value: dti, mom: prevDti !== null ? dti - prevDti : null, yoy: null },
  };

  // trailing 3 full months of spend
  const trailing = [monthOffset(-1), monthOffset(-2), monthOffset(-3)].map((k) => months.get(k)).filter(Boolean) as MonthAgg[];
  const avgExp = trailing.length ? trailing.reduce((s, a) => s + a.expenses, 0) / trailing.length : cur.expenses;

  const assetsTotal = last ? last.cash + last.equities + last.realEstate : 0;
  const deal = analyzeDeal(settings.deal);
  const proj = projectGrowth(settings.projection);
  const end = proj[proj.length - 1];

  const metrics: FinancialMetrics = {
    asOf: last?.date ?? "",
    netWorth: nw,
    assets: { cash: last?.cash ?? 0, equities: last?.equities ?? 0, realEstate: last?.realEstate ?? 0, total: assetsTotal },
    liabilities: last?.liabilities ?? 0,
    monthlyIncome: cur.income,
    monthlyExpenses: cur.expenses,
    avgMonthlyExpenses3m: avgExp,
    freeCashFlow: fcf,
    savingsRate: sr,
    emergencyFundMonths: avgExp > 0 ? (last?.cash ?? 0) / avgExp : 0,
    dti,
    grossMonthlyIncome: grossMonthly,
    monthlyDebtService: cur.debtService,
    ytdReturn: kpis.ytdReturn.value,
    allocation: {
      cash: assetsTotal ? (last.cash / assetsTotal) * 100 : 0,
      equities: assetsTotal ? (last.equities / assetsTotal) * 100 : 0,
      realEstate: assetsTotal ? (last.realEstate / assetsTotal) * 100 : 0,
    },
    targetAllocation: settings.profile.targetAllocation,
    topSpendCategories: [...cur.byCategory.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6),
    budget: {
      month: lastFull,
      total: Object.values(settings.budgets.monthly).reduce((a, b) => a + b, 0),
      spent: cur.expenses,
      over: Object.entries(settings.budgets.monthly)
        .map(([category, budget]) => ({ category, budget, spent: cur.byCategory.get(category) ?? 0 }))
        .filter((b) => b.budget > 0 && b.spent > b.budget * 1.02)
        .sort((a, b) => b.spent - b.budget - (a.spent - a.budget)),
    },
    deal: {
      noi: deal.noi,
      capRate: deal.capRate,
      cashOnCash: deal.cashOnCash,
      dscr: deal.dscr,
      monthlyCashFlow: deal.monthlyCashFlow,
    },
    projection: {
      years: settings.projection.years,
      nominalEnd: end.nominal,
      realEnd: end.real,
      monthlySwrReal: (end.real * SAFE_WITHDRAWAL_RATE) / 12,
    },
  };

  return { kpis, metrics, snapshots: snaps };
}

function rentalGross(tx: Transaction[], month: string): number {
  return tx.filter((t) => t.date.startsWith(month) && t.category === "Rental Income").reduce((s, t) => s + t.amount, 0);
}
