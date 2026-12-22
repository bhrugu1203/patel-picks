"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check, ShieldAlert, ShieldCheck } from "lucide-react";
import { Metric, NumField, Panel, Segmented, SliderField, TooltipBox } from "@/components/ui";
import { fmtCompact, fmtUsd } from "@/lib/format";
import type { Baseline } from "@/lib/planner/baseline";
import { stressTest } from "@/lib/planner/stress";
import { SeeTheMath } from "./SeeTheMath";

type Mode = "0" | "50" | "custom";

/** Layoff / income-shock stress test: runway on liquid cash and the cuts that buy the most time. */
export function StressPanel({ b }: { b: Baseline }) {
  const [mode, setMode] = useState<Mode>("0");
  const [custom, setCustom] = useState(75);
  const [months, setMonths] = useState(6);
  const [severance, setSeverance] = useState(0);
  const [benefits, setBenefits] = useState(0);
  const [cuts, setCuts] = useState<string[]>([]);
  const incomePct = mode === "custom" ? custom : Number(mode);

  const r = useMemo(() => stressTest(b, { incomePct, months, severance, benefits, cuts }), [b, incomePct, months, severance, benefits, cuts]);
  const toggle = (id: string) => setCuts((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const runway = Number.isFinite(r.runwayMonths) ? `${r.runwayMonths.toFixed(1)} mo` : "Indefinite";

  return (
    <Panel
      title="Income shock stress test"
      subtitle="What if your paycheck stopped? Rent and dividends keep coming; your cash covers the gap."
      right={<Segmented value={mode} onChange={setMode} options={[{ value: "0", label: "Layoff (0%)" }, { value: "50", label: "Pay cut (50%)" }, { value: "custom", label: "Custom" }]} />}
      bodyClass="p-6"
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
        <div className="space-y-5">
          {mode === "custom" && <SliderField label="Wages that continue" value={custom} min={0} max={100} step={5} format={(n) => `${n}%`} onChange={(n) => setCustom(Math.min(100, Math.max(0, n)))} />}
          <SliderField label="Shock lasts (months)" value={months} min={1} max={24} step={1} format={(n) => `${n} mo`} onChange={(n) => setMonths(Math.min(36, Math.max(1, Math.round(n))))} />
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Severance" prefix="$" step={500} value={severance} onChange={(n) => setSeverance(Math.max(0, n))} />
            <NumField label="Benefits / mo" prefix="$" step={50} value={benefits} onChange={(n) => setBenefits(Math.max(0, n))} />
          </div>
          <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[12.5px] ${r.survives ? "border-pos/25 bg-pos-bg" : "border-neg/25 bg-neg-bg"}`}>
            {r.survives ? <ShieldCheck size={16} className="mt-0.5 shrink-0 text-pos" /> : <ShieldAlert size={16} className="mt-0.5 shrink-0 text-neg" />}
            <span>{r.math.impact}</span>
          </div>
          <SeeTheMath trace={r.math} />
        </div>

        <div className="min-w-0">
          <div className="grid grid-cols-3 gap-3">
            <Metric label="Runway" value={runway} tone={Number.isFinite(r.runwayMonths) && r.runwayMonths < months ? "neg" : "pos"} />
            <Metric label="Monthly burn" value={fmtUsd(r.burn)} hint={r.savedByCuts > 0 ? `−${fmtUsd(r.savedByCuts)} from cuts` : undefined} />
            <Metric label="Monthly gap" value={fmtUsd(Math.max(0, r.gap))} tone={r.gap > 0 ? "warn" : "pos"} hint={`Income ${fmtUsd(r.income)}/mo`} />
          </div>
          <div className="mt-5 h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={r.series} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="stressFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-line)" vertical={false} />
                <XAxis dataKey="month" tickFormatter={(m: number) => `M${m}`} tick={{ fill: "var(--color-dim)", fontSize: 11 }} axisLine={{ stroke: "var(--color-line)" }} tickLine={false} minTickGap={16} />
                <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={{ fill: "var(--color-dim)", fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
                <ReferenceLine y={0} stroke="var(--color-neg)" strokeDasharray="3 3" />
                <ReferenceLine x={months} stroke="var(--color-line-strong)" strokeDasharray="3 3" label={{ value: "shock ends", fill: "var(--color-muted)", fontSize: 10, position: "insideTopRight" }} />
                <Tooltip
                  cursor={{ stroke: "var(--color-line-strong)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as { month: number; cash: number };
                    return <TooltipBox title={`Month ${d.month}`} rows={[{ label: "Liquid cash", value: fmtUsd(d.cash), color: "#22d3ee" }]} />;
                  }}
                />
                <Area type="linear" dataKey="cash" stroke="#22d3ee" strokeWidth={2} fill="url(#stressFill)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 border-t border-line pt-5 lg:col-span-2">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[12.5px] font-medium">Cut list</span>
            <span className="text-[11px] text-dim">ranked by monthly savings · tap to cut, green shows months of runway gained</span>
          </div>
          <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
            {r.cutList.map((c) => {
              const on = cuts.includes(c.id);
              return (
                <li key={c.id}>
                  <button
                    onClick={() => toggle(c.id)}
                    aria-pressed={on}
                    className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-[12px] transition-colors ${on ? "border-accent/40 bg-accent/[0.08]" : "border-line hover:border-line-strong"}`}
                  >
                    <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${on ? "border-accent bg-accent text-white" : "border-line-strong"}`}>{on && <Check size={11} strokeWidth={3} />}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {c.label}
                      <span className="ml-1.5 text-[10.5px] text-dim">{c.kind === "subscription" ? "subscription" : "category"}</span>
                    </span>
                    <span className="num shrink-0 text-muted">{fmtUsd(c.monthly)}/mo</span>
                    {!on && c.runwayGain > 0 && <span className="num w-14 shrink-0 text-right text-pos">+{c.runwayGain >= 99 ? "∞" : c.runwayGain.toFixed(1)} mo</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Panel>
  );
}
