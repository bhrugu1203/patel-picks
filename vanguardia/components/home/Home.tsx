"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarClock, CheckCheck, Target } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Line, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CategoryIcon, metaOf } from "@/components/category";
import { CountUp } from "@/components/CountUp";
import { Amount, TxRow } from "@/components/TxRow";
import { AdvisorStrip } from "@/components/planner/AdvisorStrip";
import { Button, DeltaBadge, EmptyState, Legend, Panel, ProgressBar, Skeleton, TooltipBox } from "@/components/ui";
import { useLedger } from "@/components/useLedger";
import { usePersistedSettings } from "@/components/useSettings";
import { type BudgetRow, budgetMonth, cumulativeSpend, daysBetween, detectRecurring, localToday, monthLabel, monthOf, relDay, shiftMonth } from "@/lib/analytics";
import { CHART } from "@/lib/theme";
import { fmtCompact, fmtSignedPct, fmtUsd } from "@/lib/format";
import type { Kpis, Snapshot, Transaction } from "@/lib/types";

const THIS = CHART.strokeGradient;
const LAST = CHART.dim;
const CAP = CHART.muted;

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function Home() {
  const { tx, patch } = useLedger();
  const { value: budgets, loaded } = usePersistedSettings("budgets");
  const { value: goals } = usePersistedSettings("goals");
  const [nw, setNw] = useState<{ kpis: Kpis; snapshots: Snapshot[] } | null>(null);

  useEffect(() => {
    fetch("/api/overview")
      .then((r) => r.json())
      .then(setNw);
  }, []);

  const today = localToday();
  const month = monthOf(today);

  const view = useMemo(() => {
    if (!tx) return null;
    const b = budgetMonth(tx, budgets.monthly, month, today);
    const thisCum = cumulativeSpend(tx, month, { upToDay: b.dayOfMonth });
    const lastCum = cumulativeSpend(tx, shiftMonth(month, -1));
    const pace = Array.from({ length: b.days }, (_, i) => ({ day: i + 1, thisMonth: thisCum[i] ?? null, lastMonth: lastCum[Math.min(i, lastCum.length - 1)] ?? null }));
    const lastAtToday = lastCum[Math.min(b.dayOfMonth, lastCum.length) - 1] ?? 0;
    const thisAtToday = thisCum[thisCum.length - 1] ?? 0;
    const recurring = detectRecurring(tx, today);
    const upcoming = recurring.filter((r) => daysBetween(today, r.nextDate) <= 14);
    const review = tx.filter((t) => !t.reviewed);
    return { b, pace, lastAtToday, thisAtToday, upcoming, review, recent: tx.slice(0, 7) };
  }, [tx, budgets, month, today]);

  if (!view || !loaded) {
    return (
      <div className="space-y-6">
        <div className="h-14 w-80 animate-pulse rounded bg-panel" />
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Skeleton className="h-[380px] xl:col-span-2" />
          <Skeleton className="h-[380px]" />
        </div>
      </div>
    );
  }

  const { b, pace, lastAtToday, thisAtToday, upcoming, review, recent } = view;
  const left = b.totalBudget - b.totalSpent;
  const daysLeft = b.days - b.dayOfMonth;
  const vsLast = thisAtToday - lastAtToday;

  const setCategory = (t: Transaction, category: string) => patch({ ids: [t.id], category });
  const setReviewed = (t: Transaction, reviewed: boolean) => patch({ ids: [t.id], reviewed });

  return (
    <div className="page-enter space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[13px] text-muted">{greeting()}</div>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em]">{monthLabel(month)}</h1>
          <p className="mt-1.5 text-[13.5px] text-muted">
            You&rsquo;ve spent <span className="num font-medium text-fg">{fmtUsd(b.totalSpent)}</span> of <span className="num font-medium text-fg">{fmtUsd(b.totalBudget)}</span> budgeted ·{" "}
            {daysLeft} day{daysLeft === 1 ? "" : "s"} left
            {review.length > 0 && (
              <>
                {" · "}
                <Link href="/transactions?view=review" className="font-medium text-accent hover:underline">
                  {review.length} to review
                </Link>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(380px,0.6fr)]">
        {/* Left to spend + pace */}
        <section className="card glow-border relative overflow-hidden rounded-2xl p-6">
          {/* faint top glow for the one hero surface on the page */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(55%_100%_at_15%_0%,rgba(51,140,237,0.16),transparent),radial-gradient(40%_80%_at_90%_0%,rgba(139,92,246,0.12),transparent)]" />
          <div className="relative flex flex-wrap items-start justify-between gap-6">
            <div>
              <div className="text-[13px] font-medium text-muted">Left to spend</div>
              <div className={`num mt-2 text-[52px] font-semibold leading-none tracking-[-0.04em] ${left < 0 ? "text-neg" : "text-gradient"}`}>
                {left < 0 ? "−" : ""}
                <CountUp value={Math.abs(left)} format={fmtUsd} />
              </div>
              <div className="mt-3 text-[13px] text-muted">
                {left < 0 ? (
                  "Over budget this month"
                ) : (
                  <>
                    <span className="num font-medium text-fg">≈ {fmtUsd(daysLeft > 0 ? left / daysLeft : left)}</span>/day for the rest of the month
                  </>
                )}
              </div>
            </div>
            <div className="inset px-4 py-3 sm:text-right">
              <div className="text-[12px] text-muted">vs. last month, same day</div>
              <div className={`num mt-1 text-[20px] font-semibold tracking-[-0.02em] ${vsLast > 0 ? "text-neg" : "text-pos"}`}>
                {vsLast > 0 ? "+" : "−"}
                {fmtUsd(Math.abs(vsLast))}
              </div>
              <div className="text-[12px] text-dim">{vsLast > 0 ? "more spent" : "less spent"}</div>
            </div>
          </div>
          <div className="relative mt-6">
            <ProgressBar value={b.totalBudget ? b.totalSpent / b.totalBudget : 0} pace={b.elapsed} height={10} label="Monthly budget used" gradient="linear-gradient(90deg, #22d3ee, #338ced 45%, #8b5cf6)" shine />
            <div className="num mt-2 flex justify-between text-[12px] text-muted">
              <span>
                <span className="font-medium text-fg">{fmtUsd(b.totalSpent)}</span> spent
              </span>
              <span>
                <span className="font-medium text-fg">{fmtUsd(b.totalBudget)}</span> budget
              </span>
            </div>
          </div>
          <div className="mt-6 border-t border-line pt-5">
            <Legend items={[{ label: "This month", color: THIS }, { label: "Last month", color: LAST, dashed: true }, { label: "Budget cap", color: CAP, dashed: true }]} />
          </div>
          <div className="mt-3 h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={pace} margin={{ top: 12, right: 12, left: 4, bottom: 4 }}>
                <defs>
                  <linearGradient id="paceFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6d7cf5" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#338ced" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="paceStroke" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#22d3ee" />
                    <stop offset="100%" stopColor="#8b5cf6" />
                  </linearGradient>
                  <filter id="paceGlow" x="-20%" y="-50%" width="140%" height="200%">
                    <feGaussianBlur stdDeviation="3" result="b" />
                    <feMerge>
                      <feMergeNode in="b" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: "var(--color-dim)", fontSize: 11 }} tickMargin={10} interval={4} />
                <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: "var(--color-dim)", fontSize: 11 }} tickMargin={8} tickFormatter={(v) => fmtCompact(v)} domain={[0, (max: number) => Math.max(max, b.totalBudget) * 1.08]} />
                <ReferenceLine
                  y={b.totalBudget}
                  stroke={CAP}
                  strokeOpacity={0.5}
                  strokeDasharray="2 4"
                  label={{ value: `Budget ${fmtCompact(b.totalBudget)}`, position: "insideTopRight", fill: "var(--color-muted)", fontSize: 11, dy: -14 }}
                />
                <Tooltip
                  cursor={{ stroke: "var(--color-line-strong)" }}
                  content={({ active, payload, label }) =>
                    active && payload?.length ? (
                      <TooltipBox
                        title={`Day ${label}`}
                        rows={payload
                          .filter((p) => p.value !== null && p.value !== undefined)
                          .map((p) => ({ label: p.dataKey === "thisMonth" ? "This month" : "Last month", value: fmtUsd(Number(p.value)), color: p.dataKey === "thisMonth" ? "#8b5cf6" : LAST }))}
                      />
                    ) : null
                  }
                />
                <Line type="monotone" dataKey="lastMonth" stroke={LAST} strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} activeDot={{ r: 3, fill: LAST, stroke: "var(--color-panel)", strokeWidth: 2 }} />
                <Area type="monotone" dataKey="thisMonth" stroke="url(#paceStroke)" strokeWidth={2.5} strokeLinecap="round" fill="url(#paceFill)" filter="url(#paceGlow)" dot={false} connectNulls={false} animationDuration={1100} activeDot={{ r: 5, fill: "#8b5cf6", stroke: "var(--color-panel)", strokeWidth: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Review queue */}
        <Panel
          title="To review"
          subtitle={review.length ? `${review.length} new transaction${review.length > 1 ? "s" : ""} to confirm` : "All caught up"}
          right={
            review.length > 0 && (
              <Button variant="ghost" onClick={() => patch({ ids: review.map((t) => t.id), reviewed: true })}>
                <CheckCheck size={13} /> Mark all
              </Button>
            )
          }
          bodyClass="py-2"
        >
          {review.length ? (
            <div className="max-h-[420px] divide-y divide-line overflow-y-auto">
              {review.slice(0, 8).map((t) => (
                <TxRow key={t.id} t={t} compact showDate onCategory={setCategory} onReview={setReviewed} />
              ))}
              {review.length > 8 && (
                <Link href="/transactions?view=review" className="block px-6 py-3.5 text-center text-[12.5px] font-medium text-accent hover:underline">
                  {review.length - 8} more in Transactions
                </Link>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
              <span className="animate-pop grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-pos/25 to-cyan/20 text-pos shadow-[0_0_30px_-6px_rgba(52,211,153,0.6)]">
                <CheckCheck size={24} strokeWidth={2.25} />
              </span>
              <div className="text-[15px] font-semibold">All caught up</div>
              <p className="max-w-xs text-[12.5px] text-muted">Every transaction is reviewed. New and imported ones will land here.</p>
            </div>
          )}
        </Panel>
      </div>

      <AdvisorStrip />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* Budgets snapshot */}
        <Panel title="Budgets" subtitle="Flexible spending this month" right={<SeeAll href="/budgets" />} className="flex flex-col" bodyClass="flex flex-1 flex-col p-6">
          <div className="space-y-4">
          {b.rows
            .filter((r) => !r.fixed)
            .sort((x, y) => y.pct - x.pct)
            .slice(0, 6)
            .map((r) => (
              <div key={r.category}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="flex items-center gap-2">
                    <CategoryIcon category={r.category} size={22} />
                    {r.category}
                  </span>
                  <span className="num text-muted">
                    <span className={r.spent > r.budget ? "text-neg" : "text-fg"}>{fmtUsd(r.spent)}</span> / {fmtUsd(r.budget)}
                  </span>
                </div>
                <ProgressBar value={r.pct} color={metaOf(r.category).color} pace={b.elapsed} label={`${r.category} budget used`} />
              </div>
            ))}
          </div>
          <BudgetFooter rows={b.rows} />
        </Panel>

        {/* Upcoming recurring */}
        <Panel title="Upcoming" subtitle="Recurring charges and deposits, next 14 days" right={<SeeAll href="/recurring" />} bodyClass="py-2">
          {upcoming.length ? (
            <div className="divide-y divide-line">
              {upcoming.slice(0, 7).map((r) => (
                <div key={r.key} className="flex items-center gap-3 px-5 py-3">
                  <CategoryIcon category={r.category} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{r.name}</div>
                    <div className="mt-0.5 truncate text-[12px] text-dim">
                      <CalendarClock size={10} className="mr-1 inline -translate-y-px" />
                      {relDay(r.nextDate, today)} · {r.cadence}
                    </div>
                  </div>
                  <Amount value={r.amount} className="shrink-0 text-[12.5px]" />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Nothing due soon" body="Recurring charges are detected automatically once they show up three times." />
          )}
        </Panel>

        {/* Net worth */}
        <NetWorthMini data={nw} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title="Recent transactions" right={<SeeAll href="/transactions" />} bodyClass="py-2" className="xl:col-span-2">
          <div className="divide-y divide-line">
            {recent.map((t) => (
              <TxRow key={t.id} t={t} showDate onCategory={setCategory} />
            ))}
          </div>
        </Panel>
        <Panel title="Goals" subtitle="Saving toward" right={<SeeAll href="/goals" />} bodyClass="space-y-5 p-6">
          {goals.goals.slice(0, 4).map((g) => (
            <div key={g.id}>
              <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
                <span className="flex items-center gap-2">
                  <Target size={13} style={{ color: g.color }} />
                  {g.name}
                </span>
                <span className="num text-muted">{Math.round((g.saved / g.target) * 100)}%</span>
              </div>
              <ProgressBar value={g.saved / g.target} color={g.color} label={`${g.name} progress`} />
              <div className="num mt-1.5 text-[12px] text-dim">
                {fmtUsd(g.saved)} of {fmtUsd(g.target)}
              </div>
            </div>
          ))}
        </Panel>
      </div>

    </div>
  );
}

function SeeAll({ href }: { href: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-[11.5px] text-muted hover:text-fg">
      See all <ArrowRight size={12} />
    </Link>
  );
}

function NetWorthMini({ data }: { data: { kpis: Kpis; snapshots: Snapshot[] } | null }) {
  if (!data) return <Skeleton className="h-[300px]" />;
  const series = data.snapshots.slice(-27).map((s) => ({ date: s.date, v: s.cash + s.equities + s.realEstate - s.liabilities }));
  const first = series[0]?.v ?? 0;
  const last = series[series.length - 1]?.v ?? 0;
  return (
    <Panel title="Net worth" subtitle="Last 6 months" right={<SeeAll href="/net-worth" />} className="flex flex-col" bodyClass="flex flex-1 flex-col p-6">
      <div className="num text-[30px] font-semibold leading-none tracking-[-0.03em]">{fmtUsd(data.kpis.netWorth.value)}</div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <DeltaBadge value={data.kpis.netWorth.mom} label="1M" format={fmtSignedPct} />
        <DeltaBadge value={first ? last / first - 1 : null} label="6M" format={fmtSignedPct} />
        <DeltaBadge value={data.kpis.netWorth.yoy} label="1Y" format={fmtSignedPct} />
      </div>
      <div className="mt-5 min-h-[180px] flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="nwMini" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#338ced" stopOpacity={0.3} />
                <stop offset="100%" stopColor="#338ced" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="nwStroke" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#8b5cf6" />
              </linearGradient>
            </defs>
            <YAxis hide domain={["dataMin", "dataMax"]} />
            <XAxis dataKey="date" hide />
            <Tooltip
              cursor={{ stroke: "var(--color-line-strong)" }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={new Date(String(payload[0].payload.date) + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    rows={[{ label: "Net worth", value: fmtUsd(Number(payload[0].value)), color: "#338ced" }]}
                  />
                ) : null
              }
            />
            <Area type="monotone" dataKey="v" stroke="url(#nwStroke)" strokeWidth={2.25} fill="url(#nwMini)" dot={false} activeDot={{ r: 4, stroke: "var(--color-panel)", strokeWidth: 2 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="num mt-2 flex justify-between text-[11px] text-dim">
        <span>{shortMonth(series[0]?.date)}</span>
        <span>{shortMonth(series[series.length - 1]?.date)}</span>
      </div>
    </Panel>
  );
}

const shortMonth = (iso?: string) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short" }) : "");

function BudgetFooter({ rows }: { rows: BudgetRow[] }) {
  const flex = rows.filter((r) => !r.fixed);
  const spent = flex.reduce((s, r) => s + r.spent, 0);
  const budget = flex.reduce((s, r) => s + r.budget, 0);
  return (
    <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-line pt-4 text-[12.5px]">
      <span className="text-muted">Total flexible</span>
      <span className="num text-muted">
        <span className={`font-semibold ${spent > budget ? "text-neg" : "text-fg"}`}>{fmtUsd(spent)}</span> / {fmtUsd(budget)}
      </span>
    </div>
  );
}
