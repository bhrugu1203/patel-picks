// Financial Health Score (0–100, five 20-point pillars) and proactive guardrail nudges.
import type { AdvisorSettings } from "../types";
import { fmtPct, fmtUsd } from "../format";
import type { Baseline } from "./baseline";
import { EXPECTED_RETURN, type MathTrace, type Severity, clamp, fvLump } from "./math";
import { HIGH_INTEREST_APR, emergencyMonths } from "./waterfall";

export type Pillar = { id: string; label: string; score: number; max: 20; value: string; target: string; math: MathTrace };
export type Nudge = { id: string; severity: Severity; title: string; detail: string; action: string; math: MathTrace };
export type HealthReport = { score: number; grade: string; pillars: Pillar[]; nudges: Nudge[] };

const grade = (s: number) => (s >= 85 ? "Excellent" : s >= 70 ? "Strong" : s >= 55 ? "Fair" : s >= 40 ? "Fragile" : "At risk");

export function healthReport(b: Baseline, a: AdvisorSettings): HealthReport {
  const income = b.wageIncome + b.otherIncome;
  const savingsRate = income > 0 ? b.surplus / income : 0;
  const grossMonthly = b.grossAnnualIncome / 12 + b.otherIncome;
  const debtService = b.essential.lines.filter((l) => l.category === "Housing" || l.category === "Debt Payment").reduce((s, l) => s + l.amount, 0);
  const dti = grossMonthly > 0 ? debtService / grossMonthly : 0;
  const highDebt = a.debts.filter((d) => d.apr >= HIGH_INTEREST_APR).reduce((s, d) => s + d.balance, 0);
  const targetMonths = emergencyMonths(a);
  const runway = b.essential.total > 0 ? b.liquidCash / b.essential.total : 0;
  const negMonths = b.history.filter((h) => h.income - h.spend < 0).length;
  const needsLife = a.dependents > 0 || a.filingStatus === "mfj";
  const coverageItems = [
    { label: "Life insurance", ok: needsLife ? a.coverage.lifeInsurance : true, na: !needsLife },
    { label: "Disability insurance", ok: a.coverage.disability, na: false },
    { label: "Will / estate plan", ok: a.coverage.will, na: false },
    { label: "Beneficiaries current", ok: a.coverage.beneficiaries, na: false },
  ];

  const srScore = clamp((savingsRate / 0.2) * 20, 0, 20);
  const dtiScore = clamp(((0.5 - dti) / (0.5 - 0.28)) * 20, 0, 20) - (highDebt > 0 ? 4 : 0);
  const efScore = clamp((runway / targetMonths) * 20, 0, 20);
  const bufferScore = clamp((savingsRate / 0.1) * 14, 0, 14) + clamp(6 - negMonths * 2, 0, 6);
  const covScore = coverageItems.filter((c) => c.ok).length * 5;

  const pillars: Pillar[] = [
    {
      id: "savings",
      label: "Savings rate",
      score: srScore,
      max: 20,
      value: fmtPct(savingsRate),
      target: "20%",
      math: {
        id: "pillar-savings",
        title: "Savings rate",
        formula: "(income − spending) ÷ income, trailing 3 full months; 20 pts at ≥ 20%",
        inputs: [
          { label: "Avg monthly income", value: fmtUsd(income) },
          { label: "Avg monthly spending", value: fmtUsd(b.spend) },
        ],
        steps: [`(${fmtUsd(income)} − ${fmtUsd(b.spend)}) ÷ ${fmtUsd(income)} = ${fmtPct(savingsRate)}`, `min(20, ${fmtPct(savingsRate)} ÷ 20% × 20) = ${srScore.toFixed(1)}`],
        result: `${srScore.toFixed(1)} / 20`,
      },
    },
    {
      id: "debt",
      label: "Debt load",
      score: Math.max(0, dtiScore),
      max: 20,
      value: fmtPct(dti),
      target: "≤ 28% DTI",
      math: {
        id: "pillar-debt",
        title: "Debt load",
        formula: "DTI = (housing + debt payments) ÷ gross monthly income; 20 pts at ≤ 28%, 0 at ≥ 50%; −4 if any debt ≥ 8% APR",
        inputs: [
          { label: "Housing + debt payments", value: `${fmtUsd(debtService)}/mo` },
          { label: "Gross monthly income", value: fmtUsd(grossMonthly) },
          { label: `Debt ≥ ${HIGH_INTEREST_APR}% APR`, value: fmtUsd(highDebt) },
        ],
        steps: [`${fmtUsd(debtService)} ÷ ${fmtUsd(grossMonthly)} = ${fmtPct(dti)}`],
        result: `${Math.max(0, dtiScore).toFixed(1)} / 20`,
      },
    },
    {
      id: "runway",
      label: "Emergency runway",
      score: efScore,
      max: 20,
      value: `${runway.toFixed(1)} mo`,
      target: `${targetMonths} mo`,
      math: {
        id: "pillar-runway",
        title: "Emergency runway",
        formula: "Liquid cash ÷ essential monthly spending, scored against your target months",
        inputs: [
          { label: "Liquid cash", value: fmtUsd(b.liquidCash) },
          { label: "Essential spending", value: `${fmtUsd(b.essential.total)}/mo` },
          { label: "Target", value: `${targetMonths} months` },
        ],
        steps: [`${fmtUsd(b.liquidCash)} ÷ ${fmtUsd(b.essential.total)} = ${runway.toFixed(1)} months`],
        result: `${efScore.toFixed(1)} / 20`,
      },
    },
    {
      id: "buffer",
      label: "Cash-flow buffer",
      score: bufferScore,
      max: 20,
      value: `${fmtUsd(b.surplus)}/mo`,
      target: "≥ 10% margin, no negative months",
      math: {
        id: "pillar-buffer",
        title: "Cash-flow buffer",
        formula: "14 pts for a ≥ 10% monthly margin + 6 pts minus 2 per negative month in the last 6",
        inputs: [
          { label: "Monthly margin", value: `${fmtUsd(b.surplus)} (${fmtPct(savingsRate)})` },
          { label: "Negative months (of 6)", value: String(negMonths) },
        ],
        steps: b.history.map((h) => `${h.month}: ${fmtUsd(h.income - h.spend)}`),
        result: `${bufferScore.toFixed(1)} / 20`,
      },
    },
    {
      id: "coverage",
      label: "Coverage & estate",
      score: covScore,
      max: 20,
      value: `${coverageItems.filter((c) => c.ok).length} of 4`,
      target: "4 of 4",
      math: {
        id: "pillar-coverage",
        title: "Coverage & estate readiness",
        formula: "5 pts each: life insurance (if anyone depends on you), disability, will, beneficiaries",
        inputs: coverageItems.map((c) => ({ label: c.label, value: c.na ? "Not needed" : c.ok ? "Yes" : "Missing" })),
        steps: [],
        result: `${covScore} / 20`,
      },
    },
  ];

  const score = Math.round(pillars.reduce((s, p) => s + p.score, 0));
  const nudges: Nudge[] = [];
  const r = EXPECTED_RETURN[a.riskTolerance];

  // Lifestyle creep: income up, savings rate not up (last 3 months vs the 3 before)
  {
    const prev = b.history.slice(0, 3);
    const recent = b.history.slice(3);
    const sum = (xs: typeof prev, f: (h: (typeof prev)[number]) => number) => xs.reduce((s, h) => s + f(h), 0) / xs.length;
    const incPrev = sum(prev, (h) => h.income);
    const incNow = sum(recent, (h) => h.income);
    const spPrev = sum(prev, (h) => h.spend);
    const spNow = sum(recent, (h) => h.spend);
    const ratePrev = incPrev > 0 ? (incPrev - spPrev) / incPrev : 0;
    const rateNow = incNow > 0 ? (incNow - spNow) / incNow : 0;
    if (incPrev > 0 && incNow > incPrev * 1.03 && rateNow <= ratePrev) {
      const raise = incNow - incPrev;
      const keep = raise * 0.5;
      nudges.push({
        id: "creep",
        severity: "watch",
        title: "Lifestyle creep",
        detail: `Income rose ${fmtUsd(raise)}/mo but spending rose ${fmtUsd(spNow - spPrev)}/mo, so your savings rate went from ${fmtPct(ratePrev)} to ${fmtPct(rateNow)}.`,
        action: `Automate half of the raise (${fmtUsd(keep)}/mo) into savings before it reaches checking.`,
        math: {
          id: "creep",
          title: "Lifestyle creep check",
          formula: "Flag when 3-mo avg income rises > 3% and the savings rate does not rise",
          inputs: [
            { label: "Income, prior 3 mo", value: fmtUsd(incPrev) },
            { label: "Income, last 3 mo", value: fmtUsd(incNow) },
            { label: "Spending, prior → last", value: `${fmtUsd(spPrev)} → ${fmtUsd(spNow)}` },
          ],
          steps: [`Savings rate ${fmtPct(ratePrev)} → ${fmtPct(rateNow)}`],
          result: `${fmtUsd(raise)}/mo of new income absorbed by spending`,
          impact: `Saving ${fmtUsd(keep)}/mo of it at ${r}% = ${fmtUsd(keep * ((Math.pow(1 + r / 1200, 120) - 1) / (r / 1200)))} in 10 years`,
        },
      });
    }
  }

  // Cash drag: cash well above the emergency target earning a low yield
  {
    const target = b.essential.total * targetMonths;
    const excess = b.liquidCash - target * 1.25;
    if (excess > 2000) {
      const drag = excess * ((r - a.cashApy) / 100);
      const tenYr = fvLump(excess, r, 10) - fvLump(excess, a.cashApy, 10);
      nudges.push({
        id: "cash-drag",
        severity: "watch",
        title: "Cash drag",
        detail: `${fmtUsd(excess)} sits above 125% of your ${targetMonths}-month emergency target, earning ${a.cashApy}%.`,
        action: `Move ${fmtUsd(excess)} through the Next Best Dollar order (debt ≥ ${HIGH_INTEREST_APR}%, tax-advantaged room, then a low-cost index fund).`,
        math: {
          id: "cash-drag",
          title: "Cost of idle cash",
          formula: "Drag = excess × (expected return − cash APY)",
          inputs: [
            { label: "Liquid cash", value: fmtUsd(b.liquidCash) },
            { label: "Emergency target × 1.25", value: fmtUsd(target * 1.25) },
            { label: "Cash APY", value: `${a.cashApy}%` },
            { label: "Expected return", value: `${r}%` },
          ],
          steps: [`Excess = ${fmtUsd(b.liquidCash)} − ${fmtUsd(target * 1.25)} = ${fmtUsd(excess)}`, `${fmtUsd(excess)} × (${r}% − ${a.cashApy}%) = ${fmtUsd(drag)}/yr`],
          result: `≈${fmtUsd(drag)}/yr forgone`,
          impact: `${fmtUsd(tenYr)} less net worth in 10 years`,
        },
      });
    }
  }

  // Budget overruns last month
  for (const o of b.budgetOver.slice(0, 2)) {
    nudges.push({
      id: `budget-${o.category}`,
      severity: o.spent > o.budget * 1.25 ? "critical" : "watch",
      title: `${o.category} over budget`,
      detail: `${fmtUsd(o.spent)} spent vs ${fmtUsd(o.budget)} budgeted in ${b.budgetMonth}.`,
      action: `Cap ${o.category} at ${fmtUsd(o.budget)} or reset the budget to the real number so the plan stays honest.`,
      math: {
        id: `budget-${o.category}`,
        title: "Budget overrun",
        formula: "Flag when spent > budget × 1.02",
        inputs: [
          { label: "Budget", value: fmtUsd(o.budget) },
          { label: "Spent", value: fmtUsd(o.spent) },
        ],
        steps: [`${fmtUsd(o.spent)} − ${fmtUsd(o.budget)} = ${fmtUsd(o.spent - o.budget)} over`],
        result: `${fmtPct(o.spent / o.budget - 1)} over`,
        impact: `${fmtUsd((o.spent - o.budget) * 12)}/yr if it repeats`,
      },
    });
  }

  // Recurring price hikes
  for (const p of b.priceHikes.slice(0, 2)) {
    nudges.push({
      id: `hike-${p.name}`,
      severity: "watch",
      title: `${p.name} price went up`,
      detail: `The latest charge is ${fmtPct(p.change)} higher than the one before.`,
      action: `Renegotiate, downgrade or cancel ${p.name}.`,
      math: {
        id: `hike-${p.name}`,
        title: "Recurring price change",
        formula: "Latest charge ÷ previous charge − 1",
        inputs: [{ label: "Monthly cost now", value: fmtUsd(p.monthly) }],
        steps: [],
        result: `+${fmtPct(p.change)}`,
        impact: `${fmtUsd(p.monthly * 12)}/yr total`,
      },
    });
  }

  // High-fee holdings
  for (const h of a.holdings.filter((x) => x.expenseRatio > 0.25)) {
    const cheap = 0.05;
    const cost = fvLump(h.balance, r - cheap, 10) - fvLump(h.balance, r - h.expenseRatio, 10);
    nudges.push({
      id: `fee-${h.id}`,
      severity: h.expenseRatio >= 0.5 ? "critical" : "watch",
      title: "High-fee holding",
      detail: `${h.name} charges ${h.expenseRatio}% a year on ${fmtUsd(h.balance)}.`,
      action: `Compare it with a broad index fund near ${cheap}% inside the same account (selling inside a 401(k) or IRA is not taxable).`,
      math: {
        id: `fee-${h.id}`,
        title: "Fee drag over 10 years",
        formula: "Cost = balance × (1 + r − cheap ER)^10 − balance × (1 + r − this ER)^10",
        inputs: [
          { label: "Balance", value: fmtUsd(h.balance) },
          { label: "Expense ratio", value: `${h.expenseRatio}%` },
          { label: "Low-cost alternative", value: `${cheap}%` },
          { label: "Gross return", value: `${r}%` },
        ],
        steps: [`${fmtUsd(h.balance)} × ${h.expenseRatio}% = ${fmtUsd((h.balance * h.expenseRatio) / 100)}/yr in fees today`],
        result: `${fmtUsd(cost)} lost over 10 years`,
        impact: `+${fmtUsd(cost)} net worth in 10 years by switching`,
      },
    });
  }

  // Coverage gaps
  const missing = coverageItems.filter((c) => !c.ok);
  if (missing.length) {
    nudges.push({
      id: "coverage",
      severity: missing.some((m) => m.label.startsWith("Disability") || m.label.startsWith("Life")) ? "critical" : "watch",
      title: "Coverage gaps",
      detail: `Missing: ${missing.map((m) => m.label.toLowerCase()).join(", ")}.`,
      action: missing.some((m) => m.label.startsWith("Will")) ? "A basic will and beneficiary review takes an afternoon; check your employer's legal and disability benefits first." : "Check your employer's group coverage before buying any individual policy.",
      math: pillars[4].math,
    });
  }

  if (savingsRate < 0) {
    nudges.unshift({
      id: "negative",
      severity: "critical",
      title: "Spending more than you earn",
      detail: `Spending averaged ${fmtUsd(b.spend)}/mo against ${fmtUsd(income)}/mo of income.`,
      action: "Open the stress tester's cut list and trim the top discretionary lines first.",
      math: pillars[0].math,
    });
  }

  const order: Record<Severity, number> = { critical: 0, watch: 1, positive: 2 };
  nudges.sort((x, y) => order[x.severity] - order[y.severity]);
  return { score, grade: grade(score), pillars, nudges };
}
