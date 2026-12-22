"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCheck, Download, Search, Wand2, X } from "lucide-react";
import { metaOf } from "@/components/category";
import { TxRow } from "@/components/TxRow";
import { Button, EmptyState, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { useLedger } from "@/components/useLedger";
import { addDaysIso, isSpend, localToday, monthLabel, monthOf } from "@/lib/analytics";
import { fmtUsd2 } from "@/lib/format";
import { merchantKey, merchantName } from "@/lib/merchant";
import type { Transaction } from "@/lib/types";

type Flow = "all" | "in" | "out";
const PAGE_DAYS = 30;

function dayHeader(iso: string, today: string): string {
  if (iso === today) return "Today";
  if (iso === addDaysIso(today, -1)) return "Yesterday";
  return new Date(iso + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: iso.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" });
}

export function Transactions() {
  const { tx, patch, remove } = useLedger();
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get("view") === "review" ? "review" : "all";
  const [q, setQ] = useState("");
  const [month, setMonth] = useState("all");
  const [cat, setCat] = useState("all");
  const [account, setAccount] = useState("all");
  const [flow, setFlow] = useState<Flow>("all");
  const [days, setDays] = useState(PAGE_DAYS);
  const [toast, setToast] = useState<{ t: Transaction; category: string; matches: number } | null>(null);
  const today = localToday();

  const options = useMemo(() => {
    const rows = tx ?? [];
    return {
      months: [...new Set(rows.map((t) => monthOf(t.date)))].sort().reverse(),
      categories: [...new Set(rows.map((t) => t.category))].sort(),
      accounts: [...new Set(rows.map((t) => t.account))].sort(),
    };
  }, [tx]);

  const filtered = useMemo(() => {
    if (!tx) return [];
    const needle = q.trim().toLowerCase();
    return tx.filter(
      (t) =>
        (view === "all" || !t.reviewed) &&
        (month === "all" || monthOf(t.date) === month) &&
        (cat === "all" || t.category === cat) &&
        (account === "all" || t.account === account) &&
        (flow === "all" || (flow === "in" ? t.amount > 0 : t.amount < 0)) &&
        (!needle || t.description.toLowerCase().includes(needle) || merchantName(t.description).toLowerCase().includes(needle) || t.category.toLowerCase().includes(needle) || String(Math.abs(t.amount)).includes(needle)),
    );
  }, [tx, q, month, cat, account, flow, view]);

  const groups = useMemo(() => {
    const m = new Map<string, Transaction[]>();
    for (const t of filtered) {
      const g = m.get(t.date);
      if (g) g.push(t);
      else m.set(t.date, [t]);
    }
    return [...m.entries()];
  }, [filtered]);

  if (!tx) return <Skeleton className="h-[600px]" />;

  const reviewCount = tx.filter((t) => !t.reviewed).length;
  const income = filtered.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const spend = filtered.filter(isSpend).reduce((s, t) => s - t.amount, 0);
  const active = q || month !== "all" || cat !== "all" || account !== "all" || flow !== "all";

  const setView = (v: "all" | "review") => router.replace(v === "review" ? "/transactions?view=review" : "/transactions", { scroll: false });

  const onCategory = (t: Transaction, category: string) => {
    patch({ ids: [t.id], category, reviewed: true });
    const key = merchantKey(t.description);
    const matches = tx.filter((x) => x.id !== t.id && merchantKey(x.description) === key && x.category !== category).length;
    setToast({ t, category, matches });
  };

  const exportCsv = () => {
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const lines = ["Date,Description,Merchant,Category,Account,Amount", ...filtered.map((t) => [t.date, esc(t.description), esc(merchantName(t.description)), esc(t.category), esc(t.account), t.amount.toFixed(2)].join(","))];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `transactions-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const select = "field w-auto";

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow="Transactions"
        title="Every dollar, in one place"
        description="Change a category and it sticks. You can apply it to every past and future transaction from that merchant."
        right={
          <div className="flex gap-2">
            <Button onClick={exportCsv}>
              <Download size={13} /> Export
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-line bg-panel p-1">
          {(["all", "review"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] ${view === v ? "bg-panel-2 text-fg shadow-[inset_0_0_0_1px_var(--color-line-strong)]" : "text-muted hover:text-fg"}`}
            >
              {v === "all" ? "All transactions" : "To review"}
              {v === "review" && reviewCount > 0 && <span className="num rounded-full bg-accent/20 px-1.5 text-[11px] text-accent">{reviewCount}</span>}
            </button>
          ))}
        </div>
        {view === "review" && reviewCount > 0 && (
          <Button onClick={() => patch({ ids: tx.filter((t) => !t.reviewed).map((t) => t.id), reviewed: true })}>
            <CheckCheck size={13} /> Mark all {reviewCount} reviewed
          </Button>
        )}
      </div>

      <section className="card rounded-2xl">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-4">
          <div className="field-group min-w-56 flex-1 gap-2 px-3">
            <Search size={13} className="text-dim" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search merchant, category or amount…"
              className="h-9 w-full bg-transparent text-[13px] placeholder:text-dim focus:outline-none"
              aria-label="Search transactions"
            />
          </div>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className={select} aria-label="Filter by month">
            <option value="all">All months</option>
            {options.months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
          <select value={cat} onChange={(e) => setCat(e.target.value)} className={select} aria-label="Filter by category">
            <option value="all">All categories</option>
            {options.categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select value={account} onChange={(e) => setAccount(e.target.value)} className={select} aria-label="Filter by account">
            <option value="all">All accounts</option>
            {options.accounts.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <Segmented value={flow} onChange={setFlow} options={[{ value: "all", label: "All" }, { value: "in", label: "In" }, { value: "out", label: "Out" }]} />
          {active && (
            <Button
              variant="ghost"
              onClick={() => {
                setQ("");
                setMonth("all");
                setCat("all");
                setAccount("all");
                setFlow("all");
              }}
            >
              <X size={12} /> Clear
            </Button>
          )}
        </div>
        <div className="num flex flex-wrap gap-x-6 gap-y-1 border-b border-line px-6 py-3 text-[12.5px] text-muted">
          <span>{filtered.length.toLocaleString()} transactions</span>
          <span>
            Income <span className="text-pos">+{fmtUsd2(income)}</span>
          </span>
          <span>
            Spending <span className="text-fg">−{fmtUsd2(spend)}</span>
          </span>
          <span>
            Net <span className={income - spend >= 0 ? "text-pos" : "text-neg"}>{income - spend >= 0 ? "+" : "−"}{fmtUsd2(Math.abs(income - spend))}</span>
          </span>
        </div>

        {groups.length ? (
          <div>
            {groups.slice(0, days).map(([date, rows]) => {
              const net = rows.reduce((s, t) => s + t.amount, 0);
              return (
                <div key={date}>
                  <div className="sticky top-16 z-10 flex items-center justify-between border-b border-line bg-[#0d1424]/95 px-6 py-2 text-[12px] font-medium backdrop-blur">
                    <span className="font-medium text-muted">{dayHeader(date, today)}</span>
                    <span className={`num ${net >= 0 ? "text-pos" : "text-dim"}`}>
                      {net >= 0 ? "+" : "−"}
                      {fmtUsd2(Math.abs(net))}
                    </span>
                  </div>
                  <div className="divide-y divide-line">
                    {rows.map((t) => (
                      <TxRow key={t.id} t={t} onCategory={onCategory} onReview={(x, r) => patch({ ids: [x.id], reviewed: r })} onDelete={(x) => remove(x.id)} />
                    ))}
                  </div>
                </div>
              );
            })}
            {groups.length > days && (
              <div className="border-t border-line px-6 py-4 text-center">
                <Button variant="ghost" onClick={() => setDays((d) => d + PAGE_DAYS)}>
                  Show older ({groups.length - days} more days)
                </Button>
              </div>
            )}
          </div>
        ) : view === "review" ? (
          <EmptyState title="You're all caught up" body="Nothing left to review. New and imported transactions will appear here." />
        ) : (
          <EmptyState title="No transactions match" body="Try clearing a filter or searching for something else." />
        )}
      </section>

      {toast && (
        <div className="fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 md:bottom-6">
          <div role="status" className="flex max-w-xl flex-wrap items-center gap-3 rounded-xl border border-line-strong bg-panel-2 px-4 py-3 text-[12.5px] shadow-2xl">
            <span className="h-2 w-2 rounded-full" style={{ background: metaOf(toast.category).color }} />
            <span className="min-w-0 flex-1">
              <span className="text-fg">{merchantName(toast.t.description)}</span> → {toast.category}.
              {toast.matches > 0 ? ` ${toast.matches} other transaction${toast.matches > 1 ? "s" : ""} from this merchant.` : ""}
            </span>
            <Button
              variant="primary"
              onClick={async () => {
                await patch({ applyToMerchant: toast.t.description, category: toast.category });
                setToast(null);
              }}
            >
              <Wand2 size={12} /> Always use {toast.category}
            </Button>
            <button onClick={() => setToast(null)} className="text-muted hover:text-fg" aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
