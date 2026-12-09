// Pure, client-safe analytics over the ledger: budgets, spending trends, recurring detection.
import { INCOME_CATEGORIES } from "./defaults";
import { merchantKey, merchantName } from "./merchant";
import type { Transaction } from "./types";

export const FIXED_CATEGORIES = new Set(["Housing", "Debt Payment", "Utilities", "Insurance", "Subscriptions"]);

export const isSpend = (t: Transaction) => t.amount < 0 && !INCOME_CATEGORIES.has(t.category);
export const isIncome = (t: Transaction) => t.amount > 0;

// ---------- dates ----------
export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const monthOf = (iso: string) => iso.slice(0, 7);
export function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function daysInMonth(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
export function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}
export function relDay(iso: string, today: string): string {
  const d = daysBetween(today, iso);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d > 1 && d < 7) return `In ${d} days`;
  return new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
export function monthLabel(ym: string, style: "short" | "long" = "long"): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: style, year: "numeric", timeZone: "UTC" });
}

// ---------- budgets ----------
export type BudgetRow = { category: string; budget: number; spent: number; remaining: number; pct: number; fixed: boolean; avg3: number };

export type BudgetMonth = {
  month: string;
  rows: BudgetRow[];
  unbudgeted: { category: string; spent: number }[];
  totalBudget: number;
  totalSpent: number;
  flexBudget: number;
  flexSpent: number;
  /** fraction of the month elapsed (1 for past months) */
  elapsed: number;
  dayOfMonth: number;
  days: number;
};

export function spendByCategory(tx: Transaction[], month: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tx) if (isSpend(t) && monthOf(t.date) === month) m.set(t.category, (m.get(t.category) ?? 0) - t.amount);
  return m;
}

export function budgetMonth(tx: Transaction[], budgets: Record<string, number>, month: string, today = localToday()): BudgetMonth {
  const spent = spendByCategory(tx, month);
  const prior = [1, 2, 3].map((i) => spendByCategory(tx, shiftMonth(month, -i)));
  const avg3 = (c: string) => prior.reduce((s, p) => s + (p.get(c) ?? 0), 0) / 3;
  const rows: BudgetRow[] = Object.entries(budgets)
    .filter(([, b]) => b > 0)
    .map(([category, budget]) => {
      const s = spent.get(category) ?? 0;
      return { category, budget, spent: s, remaining: budget - s, pct: s / budget, fixed: FIXED_CATEGORIES.has(category), avg3: avg3(category) };
    })
    .sort((a, b) => b.budget - a.budget);
  const unbudgeted = [...spent.entries()].filter(([c]) => !(budgets[c] > 0)).map(([category, s]) => ({ category, spent: s }));
  const days = daysInMonth(month);
  const curMonth = monthOf(today);
  const dayOfMonth = month === curMonth ? Number(today.slice(8, 10)) : month < curMonth ? days : 0;
  const sum = (rs: BudgetRow[], k: "budget" | "spent") => rs.reduce((s, r) => s + r[k], 0);
  const flex = rows.filter((r) => !r.fixed);
  return {
    month,
    rows,
    unbudgeted,
    totalBudget: sum(rows, "budget"),
    totalSpent: sum(rows, "spent") + unbudgeted.reduce((s, u) => s + u.spent, 0),
    flexBudget: sum(flex, "budget"),
    flexSpent: sum(flex, "spent"),
    elapsed: dayOfMonth / days,
    dayOfMonth,
    days,
  };
}

/** Cumulative daily spend for a month, for pace charts. Optionally only flexible categories. */
export function cumulativeSpend(tx: Transaction[], month: string, opts: { flexOnly?: boolean; upToDay?: number } = {}): number[] {
  const days = daysInMonth(month);
  const daily = new Array(days).fill(0);
  for (const t of tx) {
    if (!isSpend(t) || monthOf(t.date) !== month) continue;
    if (opts.flexOnly && FIXED_CATEGORIES.has(t.category)) continue;
    daily[Number(t.date.slice(8, 10)) - 1] += -t.amount;
  }
  const out: number[] = [];
  let run = 0;
  for (let i = 0; i < days; i++) {
    run += daily[i];
    out.push(run);
  }
  return opts.upToDay !== undefined ? out.slice(0, opts.upToDay) : out;
}

// ---------- spending trends ----------
export type MonthFlow = { month: string; income: number; spend: number; net: number };

export function monthlyFlows(tx: Transaction[], endMonth: string, count: number): MonthFlow[] {
  const out: MonthFlow[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const month = shiftMonth(endMonth, -i);
    let income = 0;
    let spend = 0;
    for (const t of tx) {
      if (monthOf(t.date) !== month) continue;
      if (isIncome(t)) income += t.amount;
      else if (isSpend(t)) spend += -t.amount;
    }
    out.push({ month, income, spend, net: income - spend });
  }
  return out;
}

export type MerchantTotal = { key: string; name: string; category: string; total: number; count: number };

export function topMerchants(tx: Transaction[], month: string | null, limit = 8): MerchantTotal[] {
  const m = new Map<string, MerchantTotal>();
  for (const t of tx) {
    if (!isSpend(t) || (month && monthOf(t.date) !== month)) continue;
    const key = merchantKey(t.description);
    const cur = m.get(key) ?? { key, name: merchantName(t.description), category: t.category, total: 0, count: 0 };
    cur.total += -t.amount;
    cur.count++;
    m.set(key, cur);
  }
  return [...m.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}

// ---------- recurring detection ----------
export type Cadence = "weekly" | "biweekly" | "monthly" | "quarterly";
export type RecurringItem = {
  key: string;
  name: string;
  category: string;
  kind: "income" | "subscription" | "bill";
  cadence: Cadence;
  amount: number; // typical (median) signed amount
  lastAmount: number;
  priceChange: number | null; // last vs previous, fraction
  lastDate: string;
  nextDate: string;
  monthlyCost: number; // signed, normalized to a month
  occurrences: number;
  history: { date: string; amount: number }[];
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const CADENCES: { cadence: Cadence; days: number; tol: number; perMonth: number }[] = [
  { cadence: "weekly", days: 7, tol: 1, perMonth: 52 / 12 },
  { cadence: "biweekly", days: 14, tol: 2, perMonth: 26 / 12 },
  { cadence: "monthly", days: 30.4, tol: 4, perMonth: 1 },
  { cadence: "quarterly", days: 91, tol: 8, perMonth: 1 / 3 },
];

export function detectRecurring(tx: Transaction[], today = localToday()): RecurringItem[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of tx) {
    const key = `${merchantKey(t.description)}|${t.amount > 0 ? "in" : "out"}`;
    const g = groups.get(key);
    if (g) g.push(t);
    else groups.set(key, [t]);
  }
  const out: RecurringItem[] = [];
  for (const [key, rows] of groups) {
    if (rows.length < 3) continue;
    const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    const gaps = sorted.slice(1).map((t, i) => daysBetween(sorted[i].date, t.date));
    const gap = median(gaps);
    const c = CADENCES.find((x) => Math.abs(gap - x.days) <= x.tol);
    if (!c) continue;
    // regular spacing: most gaps close to the cadence
    const regular = gaps.filter((g) => Math.abs(g - c.days) <= c.tol + 2).length / gaps.length;
    if (regular < 0.75) continue;
    // stable amounts: utilities vary, so allow some spread
    const amounts = sorted.map((t) => t.amount);
    const typical = median(amounts);
    const spread = Math.max(...amounts.map((a) => Math.abs(a - typical) / Math.abs(typical || 1)));
    if (spread > 0.45) continue;
    const last = sorted[sorted.length - 1];
    // stale: missed two cycles
    if (daysBetween(last.date, today) > c.days * 2 + c.tol) continue;
    let next = last.date;
    const step = c.cadence === "monthly" ? 0 : Math.round(c.days);
    do {
      if (c.cadence === "monthly") {
        const [y, m] = next.split("-").map(Number);
        const day = Number(last.date.slice(8, 10));
        const ym = shiftMonth(`${y}-${String(m).padStart(2, "0")}`, 1);
        next = `${ym}-${String(Math.min(day, daysInMonth(ym))).padStart(2, "0")}`;
      } else next = addDaysIso(next, step);
    } while (next < today);
    const prev = sorted[sorted.length - 2];
    const priceChange = Math.abs(prev.amount) > 0 && Math.abs(last.amount - prev.amount) / Math.abs(prev.amount) > 0.02 && spread < 0.2 ? last.amount / prev.amount - 1 : null;
    const category = last.category;
    out.push({
      key,
      name: merchantName(last.description),
      category,
      kind: last.amount > 0 ? "income" : category === "Subscriptions" ? "subscription" : "bill",
      cadence: c.cadence,
      amount: typical,
      lastAmount: last.amount,
      priceChange,
      lastDate: last.date,
      nextDate: next,
      monthlyCost: typical * c.perMonth,
      occurrences: sorted.length,
      history: sorted.slice(-8).map((t) => ({ date: t.date, amount: t.amount })),
    });
  }
  return out.sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}
