"use client";

import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { ResponsiveContainer, Sankey, Tooltip } from "recharts";
import { Button, Metric, NumField, PageHeader, Panel, Segmented, TooltipBox } from "@/components/ui";
import { SaveState, usePersistedSettings } from "@/components/useSettings";
import { allocatePaycheck } from "@/lib/finance";
import { fmtPct, fmtUsd, fmtUsd2 } from "@/lib/format";
import type { Bucket } from "@/lib/types";
import { TaxPanel } from "@/components/planner/TaxPanel";

const COLORS = ["var(--color-s1)", "var(--color-s2)", "var(--color-s3)", "var(--color-s4)", "var(--color-s5)", "var(--color-s6)", "var(--color-s7)", "var(--color-s8)"];
const UNALLOC = "#3a4350";

export function PaycheckAllocator() {
  const { value: s, update, reset, saving } = usePersistedSettings("paycheck");
  const a = allocatePaycheck(s);
  const over = a.unallocated < -0.005;

  const setBucket = (id: string, patch: Partial<Bucket>) => update((p) => ({ ...p, buckets: p.buckets.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
  const removeBucket = (id: string) => update((p) => ({ ...p, buckets: p.buckets.filter((b) => b.id !== id) }));
  const addBucket = () =>
    update((p) => (p.buckets.length >= 8 ? p : { ...p, buckets: [...p.buckets, { id: `b${Date.now()}`, name: "New bucket", mode: "pct", value: 0 }] }));

  const segments = [
    ...a.rows.map((r, i) => ({ name: r.name, value: Math.max(r.perPaycheck, 0), color: COLORS[i % COLORS.length] })),
    ...(a.unallocated > 0.005 ? [{ name: "Unallocated", value: a.unallocated, color: UNALLOC }] : []),
  ].filter((x) => x.value > 0);

  const sankey = {
    nodes: [{ name: "Take-home pay" }, ...segments.map((x) => ({ name: x.name }))],
    links: segments.map((x, i) => ({ source: 0, target: i + 1, value: x.value })),
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Paycheck & Cash Flow"
        title="Paycheck Allocator"
        description="Split every paycheck into buckets by percent or fixed dollars. Run-rates assume 26 bi-weekly or 52 weekly pay periods per year."
        right={
          <div className="flex items-center gap-3">
            <SaveState state={saving} />
            <Button variant="ghost" onClick={reset}><RotateCcw size={13} /> Reset</Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Per paycheck" value={fmtUsd2(s.amount)} hint={s.frequency === "biweekly" ? "26 checks / yr" : "52 checks / yr"} />
        <Metric label="Monthly run-rate" value={fmtUsd(a.monthlyIncome)} hint="take-home × checks ÷ 12" />
        <Metric label="Annual run-rate" value={fmtUsd(a.annualIncome)} />
        <Metric
          label={over ? "Over-allocated" : "Unallocated / check"}
          value={fmtUsd2(Math.abs(a.unallocated))}
          tone={over ? "neg" : a.unallocated > 0.005 ? "warn" : "pos"}
          hint={over ? "Buckets exceed take-home pay" : a.unallocated > 0.005 ? "Assign every dollar a job" : "Every dollar has a job"}
        />
      </div>

      <TaxPanel periods={s.frequency === "biweekly" ? 26 : 52} enteredTakeHome={s.amount} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <Panel title="Inputs" className="xl:col-span-2" right={<Segmented value={s.frequency} onChange={(frequency) => update({ ...s, frequency })} options={[{ value: "biweekly", label: "Bi-weekly" }, { value: "weekly", label: "Weekly" }]} />}>
          <NumField label="Take-home pay per check" prefix="$" step={50} value={s.amount} onChange={(amount) => update({ ...s, amount: Math.max(0, amount) })} />
          <div className="mt-5 space-y-2">
            <div className="grid grid-cols-[12px_1fr_92px_96px_20px] items-center gap-2 eyebrow">
              <span />
              <span>Bucket</span>
              <span>Mode</span>
              <span className="text-right">Value</span>
              <span />
            </div>
            {s.buckets.map((b, i) => (
              <div key={b.id} className="grid grid-cols-[12px_1fr_92px_96px_20px] items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
                <input value={b.name} onChange={(e) => setBucket(b.id, { name: e.target.value })} className="field field-sm min-w-0" aria-label="Bucket name" />
                <Segmented
                  value={b.mode}
                  onChange={(mode) => setBucket(b.id, { mode, value: mode === "pct" ? Math.round((a.rows[i].perPaycheck / (s.amount || 1)) * 1000) / 10 : Math.round(a.rows[i].perPaycheck) })}
                  options={[{ value: "pct", label: "%" }, { value: "usd", label: "$" }]}
                />
                <div className="field-group">
                  <input type="number" value={b.value} step={b.mode === "pct" ? 1 : 25} onChange={(e) => setBucket(b.id, { value: Math.max(0, Number(e.target.value)) })} className="num w-full bg-transparent px-2 py-1.5 text-right text-[12.5px] focus:outline-none" aria-label={`${b.name} value`} />
                  <span className="pr-2 text-[11px] text-dim">{b.mode === "pct" ? "%" : "$"}</span>
                </div>
                <button onClick={() => removeBucket(b.id)} className="text-dim hover:text-neg" aria-label={`Remove ${b.name}`}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <Button variant="ghost" onClick={addBucket} disabled={s.buckets.length >= 8}>
              <Plus size={13} /> Add bucket
            </Button>
          </div>
        </Panel>

        <Panel title="Flow of each paycheck" subtitle="Take-home pay routed to buckets" className="xl:col-span-3">
          <div className="mb-4">
            <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded">
              {segments.map((x) => (
                <div key={x.name} title={`${x.name}: ${fmtUsd2(x.value)}`} style={{ width: `${(x.value / Math.max(s.amount, a.allocated)) * 100}%`, background: x.color }} />
              ))}
            </div>
          </div>
          <div className="h-[320px]">
            {segments.length > 0 && (
              <ResponsiveContainer width="100%" height="100%">
                <Sankey
                  data={sankey}
                  nodePadding={18}
                  nodeWidth={10}
                  margin={{ top: 8, right: 170, bottom: 8, left: 110 }}
                  link={{ stroke: "#338ced", strokeOpacity: 0.18 }}
                  node={(props: { x: number; y: number; width: number; height: number; index: number; payload: { name: string; value: number } }) => {
                    const { x, y, width, height, index, payload } = props;
                    const color = index === 0 ? "var(--color-fg)" : segments[index - 1]?.color;
                    const left = index === 0;
                    const tx = left ? x - 8 : x + width + 8;
                    const anchor = left ? "end" : "start";
                    // Thin nodes get a single-line label so neighbours never collide.
                    if (height < 26) {
                      return (
                        <g>
                          <rect x={x} y={y} width={width} height={Math.max(height, 2)} rx={2} fill={color} />
                          <text x={tx} y={y + height / 2} textAnchor={anchor} dominantBaseline="middle" fontSize={11.5}>
                            <tspan fill="var(--color-muted)">{payload.name}</tspan>
                            <tspan fill="var(--color-fg)" dx={6}>{fmtUsd2(payload.value)}</tspan>
                          </text>
                        </g>
                      );
                    }
                    return (
                      <g>
                        <rect x={x} y={y} width={width} height={Math.max(height, 2)} rx={2} fill={color} />
                        <text x={left ? x - 8 : x + width + 8} y={y + height / 2 - 6} textAnchor={left ? "end" : "start"} dominantBaseline="middle" fontSize={11.5} fill="var(--color-muted)">
                          {payload.name}
                        </text>
                        <text x={left ? x - 8 : x + width + 8} y={y + height / 2 + 8} textAnchor={left ? "end" : "start"} dominantBaseline="middle" fontSize={11.5} fill="var(--color-fg)">
                          {fmtUsd2(payload.value)}
                        </text>
                      </g>
                    );
                  }}
                >
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0];
                      return <TooltipBox title={String(p.name)} rows={[{ label: "Per check", value: fmtUsd2(Number(p.value)) }, { label: "Share", value: fmtPct(Number(p.value) / (s.amount || 1)) }]} />;
                    }}
                  />
                </Sankey>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>

      <Panel title="Run-rate breakdown" bodyClass="overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="text-left eyebrow">
              <th className="py-2 font-medium">Bucket</th>
              <th className="py-2 text-right font-medium">Rule</th>
              <th className="py-2 text-right font-medium">Per check</th>
              <th className="py-2 text-right font-medium">Monthly</th>
              <th className="py-2 text-right font-medium">Annual</th>
              <th className="py-2 text-right font-medium">Share</th>
            </tr>
          </thead>
          <tbody>
            {a.rows.map((r, i) => (
              <tr key={r.id} className="border-t border-line">
                <td className="py-2">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
                    {r.name}
                  </span>
                </td>
                <td className="num py-2 text-right text-muted">{r.mode === "pct" ? `${r.value}%` : `${fmtUsd(r.value)} fixed`}</td>
                <td className="num py-2 text-right">{fmtUsd2(r.perPaycheck)}</td>
                <td className="num py-2 text-right">{fmtUsd(r.monthly)}</td>
                <td className="num py-2 text-right">{fmtUsd(r.annual)}</td>
                <td className="num py-2 text-right text-muted">{fmtPct(r.share)}</td>
              </tr>
            ))}
            <tr className="border-t border-line-strong font-medium">
              <td className="py-2">Total allocated</td>
              <td />
              <td className="num py-2 text-right">{fmtUsd2(a.allocated)}</td>
              <td className="num py-2 text-right">{fmtUsd(a.rows.reduce((x, r) => x + r.monthly, 0))}</td>
              <td className="num py-2 text-right">{fmtUsd(a.rows.reduce((x, r) => x + r.annual, 0))}</td>
              <td className={`num py-2 text-right ${over ? "text-neg" : ""}`}>{fmtPct(a.allocated / (s.amount || 1))}</td>
            </tr>
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
