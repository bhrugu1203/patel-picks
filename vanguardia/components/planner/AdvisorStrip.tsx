"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { fmtUsd } from "@/lib/format";
import { healthReport } from "@/lib/planner/health";
import { buildWaterfall } from "@/lib/planner/waterfall";
import { ScoreRing } from "./HealthPanel";
import { usePlan } from "./usePlan";

/** Home summary: health score plus the next three Next Best Dollar steps, linking to the full Advisor plan. */
export function AdvisorStrip() {
  const { baseline: b, advisor, goals } = usePlan();
  const plan = useMemo(() => {
    if (!b) return null;
    const w = buildWaterfall(b, advisor, goals);
    return { health: healthReport(b, advisor), steps: w.steps.filter((s) => s.status !== "done").slice(0, 3) };
  }, [b, advisor, goals]);

  if (!plan) return <div className="card h-[104px] animate-pulse rounded-2xl" />;
  const critical = plan.health.nudges.filter((n) => n.severity === "critical").length;

  return (
    <Link href="/advisor" className="card card-hover group flex flex-col gap-5 rounded-2xl px-6 py-5 lg:flex-row lg:items-center">
      <div className="flex shrink-0 items-center gap-4">
        <ScoreRing score={plan.health.score} size={64} stroke={6} />
        <div>
          <div className="eyebrow">Financial health</div>
          <div className="mt-1 text-[15px] font-semibold">{plan.health.grade}</div>
          <div className="text-[11.5px] text-muted">{critical > 0 ? `${critical} item${critical > 1 ? "s" : ""} to act on` : `${plan.health.nudges.length} guardrail note${plan.health.nudges.length === 1 ? "" : "s"}`}</div>
        </div>
      </div>
      <div className="hidden h-12 w-px bg-line lg:block" />
      <div className="min-w-0 flex-1">
        <div className="eyebrow mb-2">Next best dollar</div>
        <ol className="grid gap-2 sm:grid-cols-3">
          {plan.steps.map((s, i) => (
            <li key={s.id} className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 ${i === 0 ? "border-accent/40 bg-accent/[0.08]" : "border-line"}`}>
              <span className={`num grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10.5px] font-semibold ${i === 0 ? "bg-accent text-white" : "bg-white/[0.06] text-muted"}`}>{s.rank}</span>
              <span className="min-w-0">
                <span className="line-clamp-2 block text-[12.5px] font-medium leading-snug">{s.title}</span>
                <span className="num block truncate text-[11px] text-dim">{s.monthly > 0 ? `${fmtUsd(s.monthly)}/mo` : Number.isFinite(s.remaining) ? `${fmtUsd(s.remaining)} to go` : "Up next"}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium text-accent">
        Open plan <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
