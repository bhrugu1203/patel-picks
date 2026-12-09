"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Legend, Panel, SliderField, TooltipBox } from "@/components/ui";
import { fmtCompact, fmtUsd } from "@/lib/format";
import type { Debt } from "@/lib/types";
import { compareStrategies, type PayoffResult } from "@/lib/planner/debt";
import { monthsFrom } from "@/lib/planner/math";
import { SeeTheMath } from "./SeeTheMath";

const C = { avalanche: "var(--color-s1)", snowball: "var(--color-s2)", minimums: "var(--color-dim)" };

/** Avalanche vs snowball on every non-mortgage debt, with an adjustable extra payment. */
export function DebtPanel({ debts, asOf, extra, onExtra, maxExtra }: { debts: Debt[]; asOf: string; extra: number; onExtra: (n: number) => void; maxExtra: number }) {
  const live = debts.filter((d) => d.balance > 0);
  const cmp = useMemo(() => (live.length ? compareStrategies(live, extra, asOf) : null), [live, extra, asOf]);

  const data = useMemo(() => {
    if (!cmp) return [];
    const horizon = Math.min(Math.max(cmp.avalanche.months, cmp.snowball.months) + 6, cmp.minimums.balances.length - 1, 240);
    return Array.from({ length: horizon + 1 }, (_, m) => ({
      m,
      label: monthsFrom(asOf, m),
      avalanche: cmp.avalanche.balances[m] ?? 0,
      snowball: cmp.snowball.balances[m] ?? 0,
      minimums: cmp.minimums.balances[m] ?? 0,
    }));
  }, [cmp, asOf]);

  if (!cmp) {
    return (
      <Panel title="Debt payoff">
        <p className="text-[12.5px] text-muted">No debts in your profile. Add them in the intake to compare payoff strategies.</p>
      </Panel>
    );
  }

  return (
    <Panel title="Debt payoff: avalanche vs snowball" subtitle="Month-by-month simulation on every debt in your profile" className="flex flex-col" bodyClass="flex flex-1 flex-col gap-5 p-6">
      <SliderField label="Extra toward debt each month" value={extra} min={0} max={Math.max(500, Math.ceil(maxExtra / 50) * 50)} step={25} format={(n) => fmtUsd(n)} onChange={(n) => onExtra(Math.max(0, n))} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Strategy name="Avalanche" sub="Highest APR first" r={cmp.avalanche} asOf={asOf} best={cmp.recommended === "avalanche"} color={C.avalanche} />
        <Strategy name="Snowball" sub="Smallest balance first" r={cmp.snowball} asOf={asOf} best={cmp.recommended === "snowball"} color={C.snowball} />
        <Strategy name="Minimums only" sub="No extra payment" r={cmp.minimums} asOf={asOf} color={C.minimums} />
      </div>
      <div>
        <Legend items={[{ label: "Avalanche", color: C.avalanche }, { label: "Snowball", color: C.snowball }, { label: "Minimums only", color: C.minimums, dashed: true }]} />
        <div className="mt-3 h-[200px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--color-line)" vertical={false} />
              <XAxis dataKey="m" tickFormatter={(m: number) => (m % 12 === 0 ? `${m / 12}y` : "")} interval={0} tick={{ fill: "var(--color-dim)", fontSize: 11 }} axisLine={{ stroke: "var(--color-line)" }} tickLine={false} />
              <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={{ fill: "var(--color-dim)", fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
              <Tooltip
                cursor={{ stroke: "var(--color-line-strong)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload as (typeof data)[number];
                  return (
                    <TooltipBox
                      title={`${d.label} · month ${d.m}`}
                      rows={[
                        { label: "Avalanche", value: fmtUsd(d.avalanche), color: C.avalanche },
                        { label: "Snowball", value: fmtUsd(d.snowball), color: C.snowball },
                        { label: "Minimums", value: fmtUsd(d.minimums), color: C.minimums },
                      ]}
                    />
                  );
                }}
              />
              <Line type="monotone" dataKey="minimums" stroke={C.minimums} strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="snowball" stroke={C.snowball} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="avalanche" stroke={C.avalanche} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="mt-auto">
        <SeeTheMath trace={cmp.math} />
      </div>
    </Panel>
  );
}

function Strategy({ name, sub, r, asOf, best, color }: { name: string; sub: string; r: PayoffResult; asOf: string; best?: boolean; color: string }) {
  return (
    <div className={`inset px-4 py-3.5 ${best ? "ring-1 ring-accent/50" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[12px] font-medium">
          <span className="h-2 w-2 rounded-sm" style={{ background: color }} />
          {name}
        </span>
        {best && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent">Best</span>}
      </div>
      <div className="mt-0.5 text-[11px] text-dim">{sub}</div>
      <div className="num mt-2 text-[18px] font-semibold">{r.feasible ? monthsFrom(asOf, r.months) : "Never"}</div>
      <div className="num mt-0.5 text-[11.5px] text-muted">
        {r.feasible ? `${r.months} mo · ${fmtUsd(r.totalInterest)} interest` : "Payments don't cover interest"}
      </div>
      {r.order.length > 1 && (
        <ol className="mt-2 space-y-0.5 text-[11px] text-dim">
          {r.order.map((o, i) => (
            <li key={o.id} className="flex justify-between gap-2">
              <span className="truncate">
                {i + 1}. {o.name}
              </span>
              <span className="num shrink-0">mo {o.month}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
