"use client";

import { useMemo } from "react";
import { CheckCircle2 } from "lucide-react";
import { Panel, ProgressBar } from "@/components/ui";
import { fmtUsd } from "@/lib/format";
import { analyzeStatement } from "@/lib/planner/statement";
import { SEVERITY_STYLE, SeeTheMath } from "./SeeTheMath";

type Row = { date: string; description: string; amount: number; category: string };

/** Recurring vs one-off cash flow plus fee, recurring-drain and bottleneck flags for a set of rows. */
export function StatementChecks({ rows, title, subtitle }: { rows: Row[]; title: string; subtitle: string }) {
  const r = useMemo(() => analyzeStatement(rows), [rows]);
  if (!rows.length) return null;
  const share = r.outflow > 0 ? r.recurringOut / r.outflow : 0;

  return (
    <Panel title={title} subtitle={subtitle} bodyClass="p-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Cell label="In" value={fmtUsd(r.inflow)} tone="text-pos" />
            <Cell label="Out" value={fmtUsd(r.outflow)} />
            <Cell label="Days" value={String(r.days)} />
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between text-[12px]">
              <span className="text-muted">Recurring vs one-off outflow</span>
              <span className="num text-dim">{Math.round(share * 100)}% recurring</span>
            </div>
            <ProgressBar value={share} label="Recurring share of outflow" gradient="linear-gradient(90deg, #8b5cf6, #338ced)" height={8} />
            <div className="num mt-2 flex justify-between text-[11.5px]">
              <span className="text-muted">
                Recurring <span className="text-fg">{fmtUsd(r.recurringOut)}</span>
              </span>
              <span className="text-muted">
                One-off <span className="text-fg">{fmtUsd(r.oneOffOut)}</span>
              </span>
            </div>
          </div>
          {r.recurringMerchants.length > 0 && (
            <ul className="space-y-1 text-[12px]">
              {r.recurringMerchants.slice(0, 6).map((m) => (
                <li key={m.name} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-muted">
                    {m.name} <span className="text-dim">×{m.count}</span>
                  </span>
                  <span className="num shrink-0">{fmtUsd(m.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <div className="mb-2 text-[12px] text-muted">Flags</div>
          {r.flags.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-pos/25 bg-pos-bg px-4 py-3 text-[12.5px]">
              <CheckCircle2 size={15} className="text-pos" /> No fees, recurring drain or cash-flow bottlenecks found.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {r.flags.map((f) => {
                const s = SEVERITY_STYLE[f.severity];
                return (
                  <li key={f.id} className="inset px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-[12.5px] font-medium">{f.title}</span>
                      <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10.5px] font-medium ${s.cls}`}>{s.label}</span>
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted">{f.detail}</p>
                    <div className="mt-2">
                      <SeeTheMath trace={f.math} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  );
}

function Cell({ label, value, tone = "text-fg" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="inset px-3.5 py-2.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={`num mt-0.5 text-[15px] font-semibold ${tone}`}>{value}</div>
    </div>
  );
}
