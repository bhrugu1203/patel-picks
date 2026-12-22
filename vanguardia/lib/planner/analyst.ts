// Grounds the AI Financial Analyst in the deterministic engines. The engines do all the math; this module
// gathers their results into (1) a compact fact sheet for Claude, (2) the full "See the math" traces the
// drawer renders, keyed by id, and (3) a rules-only report built from the same numbers when Claude is unavailable.
import type { AdvisorSettings, Goal, InsightSeverity } from "../types";
import { fmtPct, fmtUsd } from "../format";
import type { Baseline } from "./baseline";
import { healthReport, type HealthReport } from "./health";
import type { MathTrace } from "./math";
import { stressTest, type ShockResult } from "./stress";
import { checkWithholding, type WithholdingCheck } from "./tax";
import { buildWaterfall, type WaterfallResult } from "./waterfall";

export type AnalystObservation = {
  title: string;
  severity: InsightSeverity;
  detail: string;
  mathRef?: string;
};

export type AnalystContext = {
  health: HealthReport;
  waterfall: WaterfallResult;
  withholding: WithholdingCheck;
  stress: ShockResult;
  liquidCash: number;
  traces: MathTrace[];
  /** Compact, model-facing summary of every engine result. Numbers only; no prose to imitate. */
  facts: Record<string, unknown>;
};

const round = (n: number) => (Number.isFinite(n) ? Math.round(n) : null);

export function buildAnalystContext(
  b: Baseline,
  a: AdvisorSettings,
  goals: Goal[],
  periods: number,
): AnalystContext {
  const health = healthReport(b, a);
  const waterfall = buildWaterfall(b, a, goals);
  const withholding = checkWithholding(
    waterfall.tax.federal,
    a.fedWithheldPerPaycheck,
    periods,
  );
  const stress = stressTest(b, {
    incomePct: 0,
    months: 6,
    severance: 0,
    benefits: 0,
    cuts: [],
  });

  const byId = new Map<string, MathTrace>();
  const add = (t: MathTrace) => {
    if (!byId.has(t.id)) byId.set(t.id, t);
  };
  health.pillars.forEach((p) => add(p.math));
  health.nudges.forEach((n) => add(n.math));
  waterfall.steps.forEach((s) => add(s.math));
  add(waterfall.tax.math);
  add(withholding.math);
  add({ ...stress.math, id: "stress" });
  const traces = [...byId.values()];

  const facts = {
    asOf: b.asOf,
    intakeComplete: a.intakeComplete,
    household: {
      filingStatus: a.filingStatus,
      dependents: a.dependents,
      incomeStability: a.incomeStability,
      riskTolerance: a.riskTolerance,
      contrib401kPct: a.contrib401kPct,
      employerMatch: `${a.employerMatchPct}% of deferrals up to ${a.employerMatchLimitPct}% of salary`,
      hsaEligible: a.hsaEligible,
      coverage: a.coverage,
    },
    balances: {
      liquidCash: round(b.liquidCash),
      equities: round(b.equities),
      realEstate: round(b.realEstate),
      liabilities: round(b.liabilities),
      netWorth: round(b.netWorth),
    },
    monthly: {
      wageIncome: round(b.wageIncome),
      otherIncome: round(b.otherIncome),
      spend: round(b.spend),
      surplus: round(b.surplus),
      essentialSpend: round(b.essential.total),
      topDiscretionary: b.discretionary
        .slice(0, 5)
        .map((d) => ({ category: d.category, avg: round(d.avg) })),
      subscriptionsTotal: round(
        b.subscriptions.reduce((s, x) => s + x.monthly, 0),
      ),
    },
    debts: a.debts.map((d) => ({
      name: d.name,
      kind: d.kind,
      balance: d.balance,
      apr: d.apr,
      minPayment: d.minPayment,
    })),
    health: {
      score: health.score,
      grade: health.grade,
      pillars: health.pillars.map((p) => ({
        mathRef: p.math.id,
        label: p.label,
        score: Math.round(p.score),
        of: p.max,
        value: p.value,
        target: p.target,
      })),
    },
    nudges: health.nudges.map((n) => ({
      mathRef: n.math.id,
      severity: n.severity,
      title: n.title,
      detail: n.detail,
      action: n.action,
    })),
    nextBestDollar: {
      monthlySurplus: round(waterfall.surplus),
      emergencyTargetMonths: waterfall.emergencyTargetMonths,
      steps: waterfall.steps.map((s) => ({
        mathRef: s.math.id,
        rank: s.rank,
        title: s.title,
        status: s.status,
        monthly: round(s.monthly),
        remaining: round(s.remaining),
        why: s.why,
      })),
    },
    taxes: {
      grossAnnual: round(b.grossAnnualIncome),
      federal: round(waterfall.tax.federal),
      marginalPct: Math.round(waterfall.tax.marginal * 100),
      effectivePct: Number((waterfall.tax.effective * 100).toFixed(1)),
      takeHomePerCheck: round(waterfall.tax.takeHomePerCheck),
      withholding: {
        mathRef: "withholding",
        status: withholding.status,
        annualGap: round(withholding.gap),
        perCheckFix: round(withholding.perCheckFix),
      },
    },
    layoffStress6mo: {
      mathRef: "stress",
      runwayMonths: Number.isFinite(stress.runwayMonths)
        ? Number(stress.runwayMonths.toFixed(1))
        : "indefinite",
      burn: round(stress.burn),
      gap: round(stress.gap),
      survives: stress.survives,
    },
    traces: traces.map((t) => ({
      mathRef: t.id,
      title: t.title,
      result: t.result,
      impact: t.impact ?? null,
    })),
  };

  return {
    health,
    waterfall,
    withholding,
    stress,
    liquidCash: b.liquidCash,
    traces,
    facts,
  };
}

/** The same report Claude would write, assembled directly from engine output. Every item cites its trace. */
export function plannerAudit(ctx: AnalystContext): {
  headline: string;
  observations: AnalystObservation[];
  actions: string[];
} {
  const { health, waterfall, withholding, stress } = ctx;
  const observations: AnalystObservation[] = [];
  const actions: string[] = [];

  const next = waterfall.next;
  observations.push({
    title: `Financial health ${health.score}/100 · ${health.grade}`,
    severity:
      health.score >= 75
        ? "positive"
        : health.score >= 55
          ? "watch"
          : "critical",
    detail:
      health.pillars
        .map((p) => `${p.label} ${Math.round(p.score)}/${p.max} (${p.value})`)
        .join("; ") + ".",
    mathRef: [...health.pillars].sort((x, y) => x.score - y.score)[0]?.math.id,
  });

  for (const n of health.nudges.slice(0, 4)) {
    observations.push({
      title: n.title,
      severity: n.severity,
      detail: n.detail,
      mathRef: n.math.id,
    });
    actions.push(n.action);
  }

  for (const s of waterfall.steps
    .filter((x) => x.status !== "done")
    .slice(0, 2)) {
    observations.push({
      title: `Next best dollar #${s.rank}: ${s.title}`,
      severity:
        s.id === "high-debt" || s.id === "starter-ef" ? "critical" : "watch",
      detail:
        `${s.why} ${s.monthly > 0 ? `${fmtUsd(s.monthly)}/mo of your ${fmtUsd(waterfall.surplus)} surplus goes here.` : ""}`.trim(),
      mathRef: s.math.id,
    });
  }
  if (next && next.monthly > 0)
    actions.unshift(
      `Route ${fmtUsd(next.monthly)}/mo to "${next.title}" before anything further down the waterfall.`,
    );

  if (withholding.status !== "on-track") {
    observations.push({
      title:
        withholding.status === "under"
          ? "Federal withholding is short"
          : "Federal withholding is high",
      severity:
        withholding.status === "under" && Math.abs(withholding.gap) > 1000
          ? "critical"
          : "watch",
      detail: withholding.math.result,
      mathRef: "withholding",
    });
    if (withholding.math.impact) actions.push(withholding.math.impact);
  }

  const runway = Number.isFinite(stress.runwayMonths)
    ? `${stress.runwayMonths.toFixed(1)} months`
    : "indefinitely";
  observations.push({
    title: stress.survives
      ? "A 6-month layoff is covered"
      : "A 6-month layoff is not covered",
    severity: stress.survives ? "positive" : "critical",
    detail: `With no paycheck, ${fmtUsd(stress.burn)}/mo of spending against ${fmtUsd(stress.income)}/mo of other income lasts ${runway} on ${fmtUsd(ctx.liquidCash)} of cash.`,
    mathRef: "stress",
  });

  const critical = health.nudges.filter(
    (n) => n.severity === "critical",
  ).length;
  const headline =
    `Health score ${health.score}/100 (${health.grade}) on a ${fmtUsd(waterfall.surplus)}/mo surplus` +
    (next ? `; your next dollar belongs in "${next.title}".` : ".") +
    (critical
      ? ` ${critical} ${critical > 1 ? "items need" : "item needs"} action now.`
      : "") +
    ` Effective federal rate ${fmtPct(waterfall.tax.effective)}.`;

  return { headline, observations, actions: [...new Set(actions)].slice(0, 5) };
}
