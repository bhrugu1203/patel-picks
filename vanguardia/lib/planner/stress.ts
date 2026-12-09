// Layoff / income-shock stress test: survival runway on liquid cash and a ranked cut list.
import { fmtPct, fmtUsd } from "../format";
import type { Baseline } from "./baseline";
import type { MathTrace } from "./math";

export type ShockInput = {
  incomePct: number; // % of wage income that continues (0 = full layoff)
  months: number; // how long the shock lasts
  severance: number; // one-time cash received at the start
  benefits: number; // monthly unemployment or other replacement income
  cuts: string[]; // ids of cut-list items the user applies
};

export type CutItem = { id: string; label: string; kind: "category" | "subscription"; monthly: number; runwayGain: number };

export type ShockResult = {
  burn: number; // monthly spending during the shock (essentials + kept discretionary)
  income: number; // monthly income during the shock
  gap: number; // monthly shortfall (> 0 drains cash)
  runwayMonths: number; // Infinity when income covers burn
  cashAtEnd: number;
  survives: boolean;
  cutList: CutItem[];
  savedByCuts: number;
  series: { month: number; cash: number }[];
  math: MathTrace;
};

export function stressTest(b: Baseline, s: ShockInput): ShockResult {
  const subs: CutItem[] = b.subscriptions.map((x) => ({ id: `sub:${x.name}`, label: x.name, kind: "subscription", monthly: x.monthly, runwayGain: 0 }));
  const subTotal = subs.reduce((t, x) => t + x.monthly, 0);
  const cats: CutItem[] = b.discretionary
    .map((d) => ({
      id: `cat:${d.category}`,
      label: d.category,
      kind: "category" as const,
      // subscriptions are listed one by one, so the category only carries any remainder
      monthly: d.category === "Subscriptions" ? Math.max(0, d.avg - subTotal) : d.avg,
      runwayGain: 0,
    }))
    .filter((c) => c.monthly >= 5);
  const all = [...cats, ...subs].sort((x, y) => y.monthly - x.monthly);
  const discretionaryTotal = all.reduce((t, c) => t + c.monthly, 0);

  const savedByCuts = all.filter((c) => s.cuts.includes(c.id)).reduce((t, c) => t + c.monthly, 0);
  const burn = b.essential.total + discretionaryTotal - savedByCuts;
  const income = b.wageIncome * (s.incomePct / 100) + b.otherIncome + s.benefits;
  const gap = burn - income;
  const startCash = b.liquidCash + s.severance;
  const runwayMonths = gap > 0 ? startCash / gap : Infinity;
  const cashAtEnd = startCash - gap * s.months;

  // how many extra months each cut buys on its own, given the current plan
  for (const c of all) {
    const g2 = gap - (s.cuts.includes(c.id) ? 0 : c.monthly);
    const r2 = g2 > 0 ? startCash / g2 : Infinity;
    c.runwayGain = Number.isFinite(runwayMonths) ? (Number.isFinite(r2) ? r2 - runwayMonths : 99) : 0;
  }

  const horizon = Math.max(s.months, 12);
  const series = Array.from({ length: horizon + 1 }, (_, m) => ({ month: m, cash: startCash - gap * Math.min(m, horizon) }));

  return {
    burn,
    income,
    gap,
    runwayMonths,
    cashAtEnd,
    survives: cashAtEnd >= 0,
    cutList: all,
    savedByCuts,
    series,
    math: {
      id: "stress",
      title: "Survival runway",
      formula: "Runway = (liquid cash + severance) ÷ (burn − shock income)",
      inputs: [
        { label: "Liquid cash", value: fmtUsd(b.liquidCash) },
        { label: "Severance", value: fmtUsd(s.severance) },
        { label: "Essential spending", value: `${fmtUsd(b.essential.total)}/mo` },
        { label: "Discretionary kept", value: `${fmtUsd(discretionaryTotal - savedByCuts)}/mo` },
        { label: `Wages at ${s.incomePct}%`, value: `${fmtUsd(b.wageIncome * (s.incomePct / 100))}/mo` },
        { label: "Other income (rent, dividends)", value: `${fmtUsd(b.otherIncome)}/mo` },
        { label: "Benefits", value: `${fmtUsd(s.benefits)}/mo` },
      ],
      steps: [
        `Burn = ${fmtUsd(b.essential.total)} + ${fmtUsd(discretionaryTotal)} − ${fmtUsd(savedByCuts)} cuts = ${fmtUsd(burn)}/mo`,
        `Gap = ${fmtUsd(burn)} − ${fmtUsd(income)} = ${fmtUsd(gap)}/mo`,
        gap > 0 ? `Runway = ${fmtUsd(startCash)} ÷ ${fmtUsd(gap)} = ${runwayMonths.toFixed(1)} months` : "Income covers burn: no drawdown",
        `After ${s.months} months: ${fmtUsd(startCash)} − ${fmtUsd(Math.max(0, gap))} × ${s.months} = ${fmtUsd(cashAtEnd)}`,
      ],
      result: Number.isFinite(runwayMonths) ? `${runwayMonths.toFixed(1)} months of runway` : "Indefinite at this income",
      impact: cashAtEnd >= 0 ? `Survives ${s.months} months with ${fmtUsd(cashAtEnd)} left (${fmtPct(cashAtEnd / Math.max(1, startCash))} of starting cash)` : `Runs out ${fmtUsd(-cashAtEnd)} short over ${s.months} months`,
    },
  };
}
