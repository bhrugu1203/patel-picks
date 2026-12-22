"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Sparkles, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CategoryIcon, metaOf } from "@/components/category";
import { Button, EmptyState, Legend, PageHeader, Panel, ProgressBar, Skeleton, TooltipBox } from "@/components/ui";
import { useLedger } from "@/components/useLedger";
import { SaveState, usePersistedSettings } from "@/components/useSettings";
import { budgetMonth, localToday, monthLabel, monthOf, monthlyFlows, shiftMonth, spendByCategory, type BudgetRow } from "@/lib/analytics";
import { CATEGORIES, INCOME_CATEGORIES } from "@/lib/defaults";
import { fmtCompact, fmtUsd } from "@/lib/format";

const SPEND_CATEGORIES = CATEGORIES.filter((c) => !INCOME_CATEGORIES.has(c));

export function Budgets() {
  const { tx } = useLedger();
  const { value: settings, update, saving, loaded } = usePersistedSettings("budgets");
  const today = localToday();
  const [month, setMonth] = useState(monthOf(today));
  const [adding, setAdding] = useState(false);

  const b = useMemo(() => (tx ? budgetMonth(tx, settings.monthly, month, today) : null), [tx, settings, month, today]);
  const history = useMemo(() => {
    if (!tx) return [];
    return monthlyFlows(tx, month, 6).map((f) => ({ ...f, label: monthLabel(f.month, "short").split(" ")[0] }));
  }, [tx, month]);

  if (!b || !loaded || !tx) return <Skeleton className="h-[600px]" />;

  const setBudget = (category: string, amount: number) =>
    update((p) => {
      const monthly = { ...p.monthly };
      if (amount > 0) monthly[category] = Math.round(amount);
      else delete monthly[category];
      return { ...p, monthly };
    });

  const suggest = () => {
    const avgs = new Map<string, number>();
    for (let i = 1; i <= 3; i++) for (const [c, v] of spendByCategory(tx, shiftMonth(monthOf(today), -i))) avgs.set(c, (avgs.get(c) ?? 0) + v / 3);
    update((p) => {
      const monthly = { ...p.monthly };
      for (const [c, v] of avgs) if (v > 5) monthly[c] = Math.ceil(v / 10) * 10;
      return { ...p, monthly };
    });
  };

  const isCurrent = month === monthOf(today);
  const left = b.totalBudget - b.totalSpent;
  const flex = b.rows.filter((r) => !r.fixed);
  const fixed = b.rows.filter((r) => r.fixed);
  const missing = SPEND_CATEGORIES.filter((c) => !(settings.monthly[c] > 0));
  const fixedBudget = b.totalBudget - b.flexBudget;
  const fixedSpent = fixed.reduce((s, r) => s + r.spent, 0);

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow="Budgets"
        title="Monthly budgets"
        description="Set a monthly limit per category. The tick on each bar shows where an even pace would put you today."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <SaveState state={saving} />
            <Button onClick={suggest}>
              <Sparkles size={13} className="text-accent" /> Suggest from last 3 months
            </Button>
            <div className="field-group h-9">
              <button className="p-1.5 text-muted hover:text-fg" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
                <ChevronLeft size={15} />
              </button>
              <span className="min-w-28 text-center text-[12.5px]">{monthLabel(month)}</span>
              <button className="p-1.5 text-muted hover:text-fg disabled:opacity-30" onClick={() => setMonth(shiftMonth(month, 1))} disabled={isCurrent} aria-label="Next month">
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard label={isCurrent ? "Left this month" : left >= 0 ? "Under budget" : "Over budget"} value={left} tone={left >= 0 ? "pos" : "neg"} sub={`${fmtUsd(b.totalSpent)} spent of ${fmtUsd(b.totalBudget)}`} progress={b.totalBudget ? b.totalSpent / b.totalBudget : 0} pace={isCurrent ? b.elapsed : undefined} />
        <SummaryCard label="Flexible spending" value={b.flexBudget - b.flexSpent} tone={b.flexSpent <= b.flexBudget ? "pos" : "neg"} sub={`${fmtUsd(b.flexSpent)} of ${fmtUsd(b.flexBudget)} · dining, groceries, shopping…`} progress={b.flexBudget ? b.flexSpent / b.flexBudget : 0} pace={isCurrent ? b.elapsed : undefined} />
        <SummaryCard label="Fixed bills" value={fixedBudget - fixedSpent} tone={fixedSpent <= fixedBudget ? "pos" : "neg"} sub={`${fmtUsd(fixedSpent)} of ${fmtUsd(fixedBudget)} · housing, loans, utilities…`} progress={fixedBudget ? fixedSpent / fixedBudget : 0} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <BudgetGroup title="Flexible" subtitle="Day-to-day spending you control" rows={flex} elapsed={isCurrent ? b.elapsed : undefined} onSet={setBudget} />
          <BudgetGroup title="Fixed bills" subtitle="Predictable monthly obligations" rows={fixed} elapsed={undefined} onSet={setBudget} />
          {b.unbudgeted.length > 0 && (
            <Panel title="Spending without a budget" subtitle="Add a limit so these show up above" bodyClass="divide-y divide-line">
              {b.unbudgeted.map((u) => (
                <div key={u.category} className="flex items-center gap-3 px-6 py-3.5">
                  <CategoryIcon category={u.category} size={30} />
                  <span className="flex-1 text-[13px]">{u.category}</span>
                  <span className="num text-[13px]">{fmtUsd(u.spent)}</span>
                  <Button variant="ghost" onClick={() => setBudget(u.category, Math.ceil(u.spent / 10) * 10)}>
                    <Plus size={12} /> Budget
                  </Button>
                </div>
              ))}
            </Panel>
          )}
          {missing.length > 0 && (
            <div>
              {adding ? (
                <Panel title="Add a budget" right={<button onClick={() => setAdding(false)} aria-label="Close" className="text-muted hover:text-fg"><X size={15} /></button>}>
                  <div className="flex flex-wrap gap-2">
                    {missing.map((c) => (
                      <button
                        key={c}
                        onClick={() => {
                          setBudget(c, 100);
                          setAdding(false);
                        }}
                        className="inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.03] py-1 pl-1 pr-3 text-[12px] text-muted hover:border-line-strong hover:text-fg"
                      >
                        <CategoryIcon category={c} size={22} /> {c}
                      </button>
                    ))}
                  </div>
                </Panel>
              ) : (
                <Button onClick={() => setAdding(true)}>
                  <Plus size={13} /> Add a category budget
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <Panel title="Spending vs. budget" subtitle="Total monthly spending, last 6 months">
            <Legend items={[{ label: "Spent", color: "#338ced" }, { label: "Current budget", color: "var(--color-warn)", dashed: true }]} />
            <div className="mt-3 h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={history} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="var(--color-line)" vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--color-dim)", fontSize: 10.5 }} />
                  <YAxis tickLine={false} axisLine={false} width={48} tick={{ fill: "var(--color-dim)", fontSize: 10.5 }} tickFormatter={(v) => fmtCompact(v)} domain={[0, (m: number) => Math.max(m, b.totalBudget) * 1.08]} />
                  <ReferenceLine y={b.totalBudget} stroke="var(--color-warn)" strokeDasharray="4 4" />
                  <Tooltip
                    cursor={{ fill: "var(--color-panel-2)" }}
                    content={({ active, payload }) =>
                      active && payload?.length ? (
                        <TooltipBox
                          title={monthLabel(String(payload[0].payload.month))}
                          rows={[
                            { label: "Spent", value: fmtUsd(Number(payload[0].value)), color: "#338ced" },
                            { label: "Budget", value: fmtUsd(b.totalBudget) },
                          ]}
                        />
                      ) : null
                    }
                  />
                  <Bar dataKey="spend" radius={[4, 4, 0, 0]} maxBarSize={34}>
                    {history.map((h) => (
                      <Cell key={h.month} fill={h.spend > b.totalBudget ? "#eb6263" : "#338ced"} fillOpacity={h.month === month ? 1 : 0.55} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel title="How budgets work" bodyClass="space-y-2 p-5 text-[12px] leading-relaxed text-muted">
            <p>Spending is every outflow in a non-income category. Refunds and income aren&rsquo;t counted.</p>
            <p>Change a category on the Transactions page and budgets update instantly.</p>
            <p>Use <span className="text-fg">Suggest from last 3 months</span> to set each limit to your recent average, then trim the ones you want to cut.</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, tone, sub, progress, pace }: { label: string; value: number; tone: "pos" | "neg"; sub: string; progress: number; pace?: number }) {
  return (
    <div className="card card-hover rounded-2xl p-5">
      <div className="text-[12px] font-medium text-muted">{label}</div>
      <div className={`num mt-3 text-[28px] font-semibold leading-none tracking-[-0.02em] ${tone === "neg" ? "text-neg" : ""}`}>
        {value < 0 ? "−" : ""}
        {fmtUsd(Math.abs(value))}
      </div>
      <div className="mb-3 mt-1.5 text-[11px] text-dim">{sub}</div>
      <ProgressBar value={progress} pace={pace} label={label} />
    </div>
  );
}

function BudgetGroup({ title, subtitle, rows, elapsed, onSet }: { title: string; subtitle: string; rows: BudgetRow[]; elapsed?: number; onSet: (c: string, n: number) => void }) {
  const budget = rows.reduce((s, r) => s + r.budget, 0);
  const spent = rows.reduce((s, r) => s + r.spent, 0);
  return (
    <Panel
      title={title}
      subtitle={subtitle}
      right={
        <span className="num text-[12px] text-muted">
          <span className="text-fg">{fmtUsd(spent)}</span> / {fmtUsd(budget)}
        </span>
      }
      bodyClass="divide-y divide-line"
    >
      {rows.length ? (
        rows.map((r) => <BudgetLine key={r.category} r={r} elapsed={elapsed} onSet={onSet} />)
      ) : (
        <EmptyState title="No budgets here yet" />
      )}
    </Panel>
  );
}

function BudgetLine({ r, elapsed, onSet }: { r: BudgetRow; elapsed?: number; onSet: (c: string, n: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(r.budget));
  const over = r.spent > r.budget;
  const commit = () => {
    const n = Number(draft);
    if (Number.isFinite(n) && n >= 0) onSet(r.category, n);
    setEditing(false);
  };
  return (
    <div className="group px-6 py-4">
      <div className="flex items-center gap-3">
        <CategoryIcon category={r.category} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[13.5px]">{r.category}</span>
            <span className="num text-[13px]">
              <span className={over ? "text-neg" : "text-fg"}>{fmtUsd(r.spent)}</span>
              <span className="text-dim"> / </span>
              {editing ? (
                <input
                  autoFocus
                  type="number"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commit}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commit();
                    if (e.key === "Escape") setEditing(false);
                  }}
                  className="num w-20 rounded border border-accent bg-panel-2 px-1.5 py-0.5 text-right text-[12.5px] focus:outline-none"
                  aria-label={`${r.category} monthly budget`}
                />
              ) : (
                <button
                  onClick={() => {
                    setDraft(String(r.budget));
                    setEditing(true);
                  }}
                  className="rounded px-1 text-muted underline decoration-line-strong decoration-dotted underline-offset-4 hover:bg-panel-2 hover:text-fg"
                  title="Edit budget"
                >
                  {fmtUsd(r.budget)}
                </button>
              )}
            </span>
          </div>
          <div className="mt-2">
            <ProgressBar value={r.pct} color={metaOf(r.category).color} pace={elapsed} label={`${r.category} budget used`} />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-dim">
            <span className={over ? "text-neg" : ""}>{over ? `${fmtUsd(r.spent - r.budget)} over` : `${fmtUsd(r.remaining)} left`}</span>
            <span className="num">3-mo avg {fmtUsd(r.avg3)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
