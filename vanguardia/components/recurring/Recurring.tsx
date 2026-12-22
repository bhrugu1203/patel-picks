"use client";

import { useMemo } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { CategoryIcon, metaOf } from "@/components/category";
import { Amount } from "@/components/TxRow";
import { EmptyState, PageHeader, Panel, Skeleton } from "@/components/ui";
import { useLedger } from "@/components/useLedger";
import { addDaysIso, daysInMonth, detectRecurring, localToday, monthLabel, monthOf, relDay, type RecurringItem } from "@/lib/analytics";
import { fmtUsd, fmtUsd2 } from "@/lib/format";

const STEP: Record<RecurringItem["cadence"], number> = { weekly: 7, biweekly: 14, monthly: 0, quarterly: 0 };

/** Dates in `month` on which this item is expected to land (past ones from history, future projected). */
function occurrencesIn(item: RecurringItem, month: string): string[] {
  const out = new Set(item.history.map((h) => h.date).filter((d) => monthOf(d) === month));
  if (item.cadence === "monthly") {
    const day = Math.min(Number(item.lastDate.slice(8, 10)), daysInMonth(month));
    out.add(`${month}-${String(day).padStart(2, "0")}`);
  } else if (item.cadence === "quarterly") {
    if (monthOf(item.nextDate) === month) out.add(item.nextDate);
  } else {
    for (let d = item.lastDate; monthOf(d) <= month; d = addDaysIso(d, STEP[item.cadence])) if (monthOf(d) === month) out.add(d);
  }
  return [...out].sort();
}

export function Recurring() {
  const { tx } = useLedger();
  const today = localToday();
  const month = monthOf(today);
  const items = useMemo(() => (tx ? detectRecurring(tx, today) : null), [tx, today]);

  if (!items) return <Skeleton className="h-[600px]" />;

  const subs = items.filter((i) => i.kind === "subscription");
  const bills = items.filter((i) => i.kind === "bill");
  const income = items.filter((i) => i.kind === "income");
  const sum = (xs: RecurringItem[]) => xs.reduce((s, i) => s + i.monthlyCost, 0);
  const upcomingThisMonth = items.filter((i) => i.kind !== "income" && monthOf(i.nextDate) === month).reduce((s, i) => s - i.amount, 0);

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow="Recurring"
        title="Bills, subscriptions & paychecks"
        description="Detected automatically from your transactions: same merchant, steady amount, regular schedule. Seen at least three times."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Bills / month" value={fmtUsd(-sum(bills))} sub={`${bills.length} recurring bills`} />
        <Stat label="Subscriptions / month" value={fmtUsd2(-sum(subs))} sub={`${fmtUsd(-sum(subs) * 12)} a year across ${subs.length}`} />
        <Stat label="Still due this month" value={fmtUsd(upcomingThisMonth)} sub="Charges not yet posted" />
        <Stat label="Recurring income / month" value={fmtUsd(sum(income))} sub={`${income.length} deposits`} tone="pos" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Group title="Subscriptions" items={subs} today={today} />
          <Group title="Bills" items={bills} today={today} />
          <Group title="Income" items={income} today={today} />
        </div>
        <div className="xl:col-span-2">
          <Calendar items={items} month={month} today={today} />
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "pos" }) {
  return (
    <div className="card card-hover rounded-2xl p-5">
      <div className="text-[12px] font-medium text-muted">{label}</div>
      <div className={`num mt-2 text-[24px] font-medium leading-none tracking-tight ${tone === "pos" ? "text-pos" : ""}`}>{value}</div>
      <div className="mt-1.5 text-[11px] text-dim">{sub}</div>
    </div>
  );
}

function Group({ title, items, today }: { title: string; items: RecurringItem[]; today: string }) {
  const total = items.reduce((s, i) => s + i.monthlyCost, 0);
  return (
    <Panel
      title={title}
      subtitle={`${items.length} detected`}
      right={<span className="num text-[12px] text-muted">{fmtUsd2(Math.abs(total))}/mo</span>}
      bodyClass="divide-y divide-line"
    >
      {items.length ? (
        items.map((i) => (
          <div key={i.key} className="flex items-center gap-3 px-6 py-3.5">
            <CategoryIcon category={i.category} size={34} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13.5px]">{i.name}</span>
                {i.priceChange !== null && (
                  <span className={`num inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] ${(i.kind === "income") === i.priceChange > 0 ? "bg-pos-bg text-pos" : "bg-neg-bg text-neg"}`}>
                    {i.priceChange > 0 ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
                    {i.priceChange > 0 ? "+" : ""}
                    {(i.priceChange * 100).toFixed(0)}%
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-dim">
                <span className="capitalize">{i.cadence}</span> · next {relDay(i.nextDate, today)} · last {new Date(i.lastDate + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}
              </div>
            </div>
            <div className="text-right">
              <Amount value={i.amount} className="text-[13px]" />
              <div className="num text-[11px] text-dim">{fmtUsd(Math.abs(i.monthlyCost * 12))}/yr</div>
            </div>
          </div>
        ))
      ) : (
        <EmptyState title={`No recurring ${title.toLowerCase()} detected`} />
      )}
    </Panel>
  );
}

function Calendar({ items, month, today }: { items: RecurringItem[]; month: string; today: string }) {
  const days = daysInMonth(month);
  const firstDow = new Date(`${month}-01T00:00:00`).getDay();
  const byDay = new Map<number, RecurringItem[]>();
  for (const i of items) for (const d of occurrencesIn(i, month)) {
    const n = Number(d.slice(8, 10));
    byDay.set(n, [...(byDay.get(n) ?? []), i]);
  }
  const cells = [...Array(firstDow).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const todayN = monthOf(today) === month ? Number(today.slice(8, 10)) : 0;
  return (
    <Panel title="Calendar" subtitle={monthLabel(month)}>
      <div className="grid grid-cols-7 gap-1 eyebrow text-center">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <div key={i} className="pb-1">
            {d}
          </div>
        ))}
        {cells.map((n, i) => {
          if (n === null) return <div key={`e${i}`} />;
          const due = byDay.get(n) ?? [];
          const out = due.filter((d) => d.kind !== "income").reduce((s, d) => s - d.amount, 0);
          const inc = due.some((d) => d.kind === "income");
          return (
            <div
              key={n}
              title={due.map((d) => `${d.name} ${fmtUsd2(Math.abs(d.amount))}`).join("\n")}
              className={`flex aspect-square flex-col items-center justify-start gap-1 rounded-lg border p-1 ${n === todayN ? "border-accent/70 bg-accent/10" : due.length ? "border-line bg-panel-2" : "border-transparent"} ${n < todayN ? "opacity-50" : ""}`}
            >
              <span className={`num text-[11px] normal-case ${n === todayN ? "text-fg" : "text-muted"}`}>{n}</span>
              <span className="flex flex-wrap justify-center gap-0.5">
                {due.slice(0, 4).map((d) => (
                  <span key={d.key} className="h-1.5 w-1.5 rounded-full" style={{ background: metaOf(d.category).color }} />
                ))}
              </span>
              {out > 0 && <span className="num hidden text-[11px] normal-case tracking-normal text-dim sm:block">{out >= 1000 ? `${(out / 1000).toFixed(1)}k` : Math.round(out)}</span>}
              {inc && out === 0 && <span className="num hidden text-[11px] normal-case tracking-normal text-pos sm:block">pay</span>}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] text-dim">Dots use category colors. Hover a day to see what&rsquo;s due.</p>
    </Panel>
  );
}
