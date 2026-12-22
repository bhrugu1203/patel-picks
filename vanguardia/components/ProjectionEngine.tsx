"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Legend, Metric, PageHeader, Panel, SliderField, TooltipBox } from "@/components/ui";
import { SaveState, usePersistedSettings } from "@/components/useSettings";
import { projectGrowth, SAFE_WITHDRAWAL_RATE } from "@/lib/finance";
import { fmtCompact, fmtPct, fmtUsd } from "@/lib/format";
import { ScenarioSimulator } from "@/components/planner/ScenarioSimulator";

const C = { nominal: "var(--color-s1)", real: "var(--color-s3)", contrib: "var(--color-dim)" };

export function ProjectionEngine() {
  const { value: p, update, reset, saving } = usePersistedSettings("projection");
  const data = useMemo(() => projectGrowth(p), [p]);
  const [hoverYear, setHoverYear] = useState<number | null>(null);
  const end = data[data.length - 1];
  const growth = end.nominal - end.contributed;
  const realRate = (1 + p.annualReturn / 100) / (1 + p.inflation / 100) - 1;
  const swrNominal = (end.nominal * SAFE_WITHDRAWAL_RATE) / 12;
  const swrReal = (end.real * SAFE_WITHDRAWAL_RATE) / 12;
  const target = new Date().getFullYear() + p.years;
  const milestone = data.find((d) => d.real >= 1_000_000);
  const sel = hoverYear !== null ? data[hoverYear] : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Wealth & Retirement"
        title="Projection Engine"
        description="Monthly-compounded growth with end-of-month contributions. Real values are deflated by cumulative inflation to today's dollars."
        right={
          <div className="flex items-center gap-3">
            <SaveState state={saving} />
            <Button variant="ghost" onClick={reset}><RotateCcw size={13} /> Reset</Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label={`Nominal value · ${target}`} value={fmtUsd(end.nominal)} hint={`${fmtUsd(end.contributed)} contributed + ${fmtUsd(growth)} growth`} />
        <Metric label="Real value (today's $)" value={fmtUsd(end.real)} tone="pos" hint={`Real return ${fmtPct(realRate, 2)} / yr`} />
        <Metric label="4% rule · monthly income" value={fmtUsd(swrReal)} tone="pos" hint={`${fmtUsd(swrNominal)}/mo in ${target} dollars`} />
        <Metric label="Real $1M milestone" value={milestone ? `Year ${milestone.year}` : "Not reached"} tone={milestone ? "fg" : "warn"} hint={milestone ? `${new Date().getFullYear() + milestone.year}` : `Within ${p.years} yrs`} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Panel title="Assumptions" className="xl:col-span-1" bodyClass="space-y-6 p-5">
          <SliderField label="Starting principal" value={p.principal} min={0} max={2_000_000} step={5000} format={fmtCompact} onChange={(principal) => update({ ...p, principal })} />
          <SliderField label="Monthly contribution" value={p.monthly} min={0} max={15000} step={50} format={fmtCompact} onChange={(monthly) => update({ ...p, monthly })} />
          <SliderField label="Expected annual return (%)" value={p.annualReturn} min={0} max={15} step={0.1} format={(n) => `${n}%`} onChange={(annualReturn) => update({ ...p, annualReturn })} />
          <SliderField label="Inflation rate (%)" value={p.inflation} min={0} max={10} step={0.1} format={(n) => `${n}%`} onChange={(inflation) => update({ ...p, inflation })} />
          <SliderField label="Time horizon (years)" value={p.years} min={1} max={50} step={1} format={(n) => `${n}y`} onChange={(years) => update({ ...p, years: Math.max(1, Math.round(years)) })} />
        </Panel>

        <Panel
          title="Nominal vs. inflation-adjusted value"
          subtitle={sel ? <span className="num">Year {sel.year}: {fmtUsd(sel.nominal)} nominal · {fmtUsd(sel.real)} real</span> : "Hover the chart to inspect a year"}
          className="xl:col-span-2"
        >
          <div className="mb-3">
            <Legend items={[{ label: "Nominal", color: C.nominal }, { label: "Real (today's $)", color: C.real }, { label: "Total contributed", color: C.contrib, dashed: true }]} />
          </div>
          <div className="h-[380px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 4, right: 12, left: 0, bottom: 0 }} onMouseMove={(s) => setHoverYear(typeof s?.activeTooltipIndex === "number" ? s.activeTooltipIndex : null)} onMouseLeave={() => setHoverYear(null)}>
                <defs>
                  <linearGradient id="projFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#338ced" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#338ced" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-line)" vertical={false} />
                <XAxis dataKey="year" tickFormatter={(y: number) => `Y${y}`} tick={{ fill: "var(--color-dim)", fontSize: 11 }} axisLine={{ stroke: "var(--color-line)" }} tickLine={false} minTickGap={24} />
                <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={{ fill: "var(--color-dim)", fontSize: 11 }} axisLine={false} tickLine={false} width={64} />
                {milestone && <ReferenceLine x={milestone.year} stroke="var(--color-line-strong)" strokeDasharray="3 3" label={{ value: "$1M real", fill: "var(--color-muted)", fontSize: 10, position: "insideTopLeft" }} />}
                <Tooltip
                  cursor={{ stroke: "var(--color-line-strong)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as (typeof data)[number];
                    return (
                      <TooltipBox
                        title={`Year ${d.year} · ${new Date().getFullYear() + d.year}`}
                        rows={[
                          { label: "Nominal", value: fmtUsd(d.nominal), color: C.nominal },
                          { label: "Real", value: fmtUsd(d.real), color: C.real },
                          { label: "Contributed", value: fmtUsd(d.contributed), color: C.contrib },
                          { label: "4% rule /mo (real)", value: fmtUsd((d.real * SAFE_WITHDRAWAL_RATE) / 12) },
                        ]}
                      />
                    );
                  }}
                />
                <Area type="monotone" dataKey="nominal" stroke={C.nominal} strokeWidth={2} fill="url(#projFill)" activeDot={{ r: 4, stroke: "var(--color-panel)", strokeWidth: 2 }} />
                <Line type="monotone" dataKey="real" stroke={C.real} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "var(--color-panel)", strokeWidth: 2 }} />
                <Line type="monotone" dataKey="contributed" stroke={C.contrib} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Milestones" bodyClass="overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="text-left eyebrow">
              <th className="py-2 font-medium">Year</th>
              <th className="py-2 text-right font-medium">Contributed</th>
              <th className="py-2 text-right font-medium">Nominal</th>
              <th className="py-2 text-right font-medium">Real (today&apos;s $)</th>
              <th className="py-2 text-right font-medium">4% rule / mo (real)</th>
            </tr>
          </thead>
          <tbody>
            {data.filter((d) => d.year > 0 && (d.year % 5 === 0 || d.year === p.years)).map((d) => (
              <tr key={d.year} className="border-t border-line">
                <td className="num py-2">Y{d.year} <span className="text-dim">· {new Date().getFullYear() + d.year}</span></td>
                <td className="num py-2 text-right text-muted">{fmtUsd(d.contributed)}</td>
                <td className="num py-2 text-right">{fmtUsd(d.nominal)}</td>
                <td className="num py-2 text-right text-pos">{fmtUsd(d.real)}</td>
                <td className="num py-2 text-right">{fmtUsd((d.real * SAFE_WITHDRAWAL_RATE) / 12)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <ScenarioSimulator start={["car"]} subtitle="Life events against your real ledger: cash flow, emergency runway, debt-free date and net worth at your risk profile's return" />
    </div>
  );
}
