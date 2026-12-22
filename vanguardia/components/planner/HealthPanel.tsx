"use client";

import { Lightbulb } from "lucide-react";
import { Panel, ProgressBar } from "@/components/ui";
import type { HealthReport } from "@/lib/planner/health";
import { SEVERITY_STYLE, SeeTheMath } from "./SeeTheMath";

export function ScoreRing({ score, size = 132, stroke = 10 }: { score: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Financial health score ${score} of 100`}>
      <defs>
        <linearGradient id="scoreGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="55%" stopColor="#338ced" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="url(#scoreGrad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - score / 100)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dashoffset 900ms ease-out" }}
      />
      <text x="50%" y="48%" textAnchor="middle" dominantBaseline="middle" className="num" fill="var(--color-fg)" fontSize={size * 0.27} fontWeight={600}>
        {score}
      </text>
      <text x="50%" y="68%" textAnchor="middle" fill="var(--color-dim)" fontSize={11}>
        of 100
      </text>
    </svg>
  );
}

export function HealthPanel({ report }: { report: HealthReport }) {
  return (
    <Panel title="Financial health score" subtitle="Five pillars, 20 points each. Every score is computed from your ledger and profile." className="flex flex-col" bodyClass="flex-1 p-6">
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
        <div className="flex shrink-0 flex-col items-center gap-2">
          <ScoreRing score={report.score} />
          <span className="tag">{report.grade}</span>
        </div>
        <ul className="w-full min-w-0 flex-1 space-y-4">
          {report.pillars.map((p) => (
            <li key={p.id}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className="truncate font-medium">{p.label}</span>
                <span className="num shrink-0 text-muted">
                  <span className="font-semibold text-fg">{Math.round(p.score)}</span>/20
                </span>
              </div>
              <ProgressBar value={p.score / 20} label={p.label} gradient="linear-gradient(90deg, #22d3ee, #338ced)" />
              <div className="num mt-1.5 text-[11.5px] text-dim">
                <span className="text-muted">{p.value}</span> · target {p.target}
              </div>
              <div className="mt-1">
                <SeeTheMath trace={p.math} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

export function NudgesPanel({ report }: { report: HealthReport }) {
  return (
    <Panel title="Guardrails" subtitle="Lifestyle creep, cash drag, fee drag and anomalies, each with one fix" className="flex flex-col" bodyClass="flex-1 p-0">
      {report.nudges.length === 0 ? (
        <div className="px-6 py-10 text-center text-[12.5px] text-muted">Nothing to flag. Spending, cash and fees are all within guardrails.</div>
      ) : (
        <ul className="divide-y divide-line">
          {report.nudges.map((n) => {
            const s = SEVERITY_STYLE[n.severity];
            return (
              <li key={n.id} className="px-6 py-4">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[13px] font-medium">{n.title}</span>
                  <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10.5px] font-medium ${s.cls}`}>{s.label}</span>
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">{n.detail}</p>
                <p className="mt-2 flex gap-1.5 text-[12px] leading-relaxed text-fg">
                  <Lightbulb size={13} className="mt-0.5 shrink-0 text-warn" />
                  {n.action}
                </p>
                <div className="mt-2">
                  <SeeTheMath trace={n.math} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
