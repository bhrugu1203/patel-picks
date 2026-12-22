"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CategoryIcon, metaOf } from "@/components/category";
import { DeltaBadge, KpiCard, Legend, PageHeader, Panel, Skeleton, TooltipBox } from "@/components/ui";
import { useLedger } from "@/components/useLedger";
import { localToday, monthLabel, monthOf, monthlyFlows, shiftMonth, spendByCategory, topMerchants } from "@/lib/analytics";
import { CHART } from "@/lib/theme";
import { fmtCompact, fmtPct, fmtSignedUsd, fmtUsd } from "@/lib/format";

const INCOME_C = CHART.income;
const SPEND_C = CHART.spend;

export function Spending() {
  const { tx } = useLedger();
  const today = localToday();
  const current = monthOf(today);
  // default to the last complete month: a partial month makes every comparison look rosy
  const [month, setMonth] = useState(shiftMonth(current, -1));

  const data = useMemo(() => {
    if (!tx) return null;
    const flows = monthlyFlows(tx, month, 6);
    const cur = flows[flows.length - 1];
    const prev = flows[flows.length - 2];
    const byCat = spendByCategory(tx, month);
    const prior = [1, 2, 3].map((i) => spendByCategory(tx, shiftMonth(month, -i)));
    const cats = [...byCat.entries()]
      .map(([category, amount]) => ({ category, amount, avg: prior.reduce((s, p) => s + (p.get(category) ?? 0), 0) / 3 }))
      .sort((a, b) => b.amount - a.amount);
    return { flows: flows.map((f) => ({ ...f, label: monthLabel(f.month, "short").split(" ")[0] })), cur, prev, cats, merchants: topMerchants(tx, month, 10) };
  }, [tx, month]);

  if (!data) return <Skeleton className="h-[600px]" />;
  const { flows, cur, prev, cats, merchants } = data;
  const rate = cur.income > 0 ? cur.net / cur.income : 0;
  const prevRate = prev && prev.income > 0 ? prev.net / prev.income : null;
  const maxCat = cats[0]?.amount ?? 1;
  const partial = month === current;

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow="Spending"
        title="Where your money went"
        description={partial ? "This month is still in progress, so totals are partial." : "Month in review, compared with the month before and your 3-month average."}
        right={
          <div className="field-group h-9">
            <button className="p-1.5 text-muted hover:text-fg" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
              <ChevronLeft size={15} />
            </button>
            <span className="min-w-28 text-center text-[12.5px]">{monthLabel(month)}</span>
            <button className="p-1.5 text-muted hover:text-fg disabled:opacity-30" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month === current} aria-label="Next month">
              <ChevronRight size={15} />
            </button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Income" value={fmtUsd(cur.income)} badges={<DeltaBadge value={prev ? cur.income - prev.income : null} label="vs prior" format={fmtSignedUsd} />} />
        <KpiCard label="Spending" value={fmtUsd(cur.spend)} badges={<DeltaBadge value={prev ? cur.spend - prev.spend : null} label="vs prior" format={fmtSignedUsd} invert />} />
        <KpiCard label="Net saved" value={`${cur.net < 0 ? "−" : ""}${fmtUsd(Math.abs(cur.net))}`} badges={<DeltaBadge value={prev ? cur.net - prev.net : null} label="vs prior" format={fmtSignedUsd} />} />
        <KpiCard
          label="Savings rate"
          value={fmtPct(rate)}
          badges={<DeltaBadge value={prevRate !== null ? rate - prevRate : null} label="vs prior" format={(n) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(1)} pts`} />}
        />
      </div>

      <Panel title="Income vs. spending" subtitle="Six months ending in the selected month">
        <Legend items={[{ label: "Income", color: INCOME_C }, { label: "Spending", color: SPEND_C }]} />
        <div className="mt-3 h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={flows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2}>
              <CartesianGrid stroke="var(--color-line)" vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--color-dim)", fontSize: 11 }} />
              <YAxis tickLine={false} axisLine={false} width={48} tick={{ fill: "var(--color-dim)", fontSize: 10.5 }} tickFormatter={(v) => fmtCompact(v)} />
              <Tooltip
                cursor={{ fill: "var(--color-panel-2)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as (typeof flows)[number];
                  return (
                    <TooltipBox
                      title={monthLabel(p.month)}
                      rows={[
                        { label: "Income", value: fmtUsd(p.income), color: INCOME_C },
                        { label: "Spending", value: fmtUsd(p.spend), color: SPEND_C },
                        { label: "Net", value: `${p.net < 0 ? "−" : "+"}${fmtUsd(Math.abs(p.net))}` },
                      ]}
                    />
                  );
                }}
              />
              <Bar dataKey="income" fill={INCOME_C} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="spend" fill={SPEND_C} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <Panel title="By category" subtitle={`${monthLabel(month)} · change vs. 3-month average`} className="xl:col-span-3" bodyClass="divide-y divide-line">
          {cats.map((c) => {
            const delta = c.amount - c.avg;
            return (
              <div key={c.category} className="flex items-center gap-3 px-6 py-3.5">
                <CategoryIcon category={c.category} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span>{c.category}</span>
                    <span className="num">{fmtUsd(c.amount)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <div className="h-1.5 flex-1 rounded-full bg-line">
                      <div className="h-full rounded-full" style={{ width: `${(c.amount / maxCat) * 100}%`, background: metaOf(c.category).color }} />
                    </div>
                    <span className="num w-10 text-right text-[11px] text-dim">{fmtPct(c.amount / (cur.spend || 1), 0)}</span>
                    <span className={`num w-16 text-right text-[11px] ${Math.abs(delta) < 1 ? "text-dim" : delta > 0 ? "text-neg" : "text-pos"}`}>
                      {c.avg > 0 ? fmtSignedUsd(delta) : "new"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </Panel>
        <Panel title="Top merchants" subtitle={monthLabel(month)} className="xl:col-span-2" bodyClass="divide-y divide-line">
          {merchants.map((m, i) => (
            <div key={m.key} className="flex items-center gap-3 px-6 py-3">
              <span className="num w-4 text-[11px] text-dim">{i + 1}</span>
              <CategoryIcon category={m.category} size={26} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px]">{m.name}</div>
                <div className="text-[11px] text-dim">
                  {m.count} transaction{m.count > 1 ? "s" : ""}
                </div>
              </div>
              <span className="num text-[13px]">{fmtUsd(m.total)}</span>
            </div>
          ))}
        </Panel>
      </div>
    </div>
  );
}
