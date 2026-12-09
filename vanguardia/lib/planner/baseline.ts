// Turns the raw ledger and latest balance snapshot into the household baseline every engine starts from.
import { budgetMonth, detectRecurring, localToday, monthOf, shiftMonth, isSpend } from "../analytics";
import type { RecurringItem } from "../analytics";
import type { SettingsMap, Snapshot, Transaction } from "../types";

/** Bills that keep coming no matter what: averaged over the trailing three months. */
const ESSENTIAL_FIXED = ["Housing", "Debt Payment", "Utilities", "Insurance", "Health"];
/** Variable needs: the lowest of the trailing three months is the bare-bones baseline. */
const ESSENTIAL_VARIABLE = ["Groceries", "Transportation"];
const WAGE_CATEGORIES = new Set(["Income"]);

export type CategoryAvg = { category: string; avg: number };

export type Baseline = {
  asOf: string; // today, YYYY-MM-DD
  window: string[]; // the trailing full months used, oldest first
  liquidCash: number;
  equities: number;
  realEstate: number;
  liabilities: number;
  netWorth: number;
  grossAnnualIncome: number;
  wageIncome: number; // monthly, trailing avg (paychecks)
  otherIncome: number; // monthly, trailing avg (rent, dividends): survives a layoff
  spend: number; // monthly, trailing avg
  surplus: number; // monthly, income − spend
  essential: { total: number; lines: { category: string; amount: number; basis: string }[] };
  discretionary: CategoryAvg[]; // non-essential categories plus groceries/transport above baseline
  subscriptions: { name: string; monthly: number }[];
  recurring: RecurringItem[];
  history: { month: string; income: number; spend: number; rate: number }[]; // last 6 full months
  budgetOver: { category: string; budget: number; spent: number }[];
  budgetMonth: string;
  priceHikes: { name: string; change: number; monthly: number }[];
};

export function buildBaseline(tx: Transaction[], snap: Snapshot | undefined, settings: Pick<SettingsMap, "profile" | "budgets">, today = localToday()): Baseline {
  const cur = monthOf(today);
  const window = [3, 2, 1].map((n) => shiftMonth(cur, -n));
  const six = [6, 5, 4, 3, 2, 1].map((n) => shiftMonth(cur, -n));

  const byMonth = new Map<string, { wage: number; other: number; spend: number; cat: Map<string, number> }>();
  for (const m of six) byMonth.set(m, { wage: 0, other: 0, spend: 0, cat: new Map() });
  for (const t of tx) {
    const a = byMonth.get(monthOf(t.date));
    if (!a) continue;
    if (t.amount > 0) {
      if (WAGE_CATEGORIES.has(t.category)) a.wage += t.amount;
      else a.other += t.amount;
    } else if (isSpend(t)) {
      a.spend += -t.amount;
      a.cat.set(t.category, (a.cat.get(t.category) ?? 0) - t.amount);
    }
  }
  const win = window.map((m) => byMonth.get(m)!);
  const avg = (f: (a: (typeof win)[number]) => number) => win.reduce((s, a) => s + f(a), 0) / win.length;
  const catAvg = (c: string) => avg((a) => a.cat.get(c) ?? 0);
  const catMin = (c: string) => Math.min(...win.map((a) => a.cat.get(c) ?? 0));

  const wageIncome = avg((a) => a.wage);
  const otherIncome = avg((a) => a.other);
  const spend = avg((a) => a.spend);

  const lines = [
    ...ESSENTIAL_FIXED.map((c) => ({ category: c, amount: catAvg(c), basis: "3-mo average" })),
    ...ESSENTIAL_VARIABLE.map((c) => ({ category: c, amount: catMin(c), basis: "lowest recent month" })),
  ].filter((l) => l.amount > 0);
  const essentialTotal = lines.reduce((s, l) => s + l.amount, 0);

  const allCats = new Set<string>();
  for (const a of win) for (const c of a.cat.keys()) allCats.add(c);
  const discretionary: CategoryAvg[] = [];
  for (const c of allCats) {
    if (ESSENTIAL_FIXED.includes(c)) continue;
    const extra = ESSENTIAL_VARIABLE.includes(c) ? catAvg(c) - catMin(c) : catAvg(c);
    if (extra >= 1) discretionary.push({ category: ESSENTIAL_VARIABLE.includes(c) ? `${c} (above baseline)` : c, avg: extra });
  }
  discretionary.sort((a, b) => b.avg - a.avg);

  const recurring = detectRecurring(tx, today);
  const subscriptions = recurring
    .filter((r) => r.kind === "subscription")
    .map((r) => ({ name: r.name, monthly: -r.monthlyCost }))
    .sort((a, b) => b.monthly - a.monthly);
  const priceHikes = recurring
    .filter((r) => r.kind !== "income" && r.priceChange !== null && r.priceChange > 0)
    .map((r) => ({ name: r.name, change: r.priceChange as number, monthly: -r.monthlyCost }));

  const lastFull = shiftMonth(cur, -1);
  const bm = budgetMonth(tx, settings.budgets.monthly, lastFull, today);
  const budgetOver = bm.rows.filter((r) => r.budget > 0 && r.spent > r.budget * 1.02).map((r) => ({ category: r.category, budget: r.budget, spent: r.spent }));

  const liquidCash = snap?.cash ?? 0;
  const equities = snap?.equities ?? 0;
  const realEstate = snap?.realEstate ?? 0;
  const liabilities = snap?.liabilities ?? 0;

  return {
    asOf: today,
    window,
    liquidCash,
    equities,
    realEstate,
    liabilities,
    netWorth: liquidCash + equities + realEstate - liabilities,
    grossAnnualIncome: settings.profile.grossAnnualIncome,
    wageIncome,
    otherIncome,
    spend,
    surplus: wageIncome + otherIncome - spend,
    essential: { total: essentialTotal, lines },
    discretionary,
    subscriptions,
    recurring,
    history: six.map((m) => {
      const a = byMonth.get(m)!;
      const income = a.wage + a.other;
      return { month: m, income, spend: a.spend, rate: income > 0 ? (income - a.spend) / income : 0 };
    }),
    budgetOver,
    budgetMonth: lastFull,
    priceHikes,
  };
}
