"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeftRight, Building2, Compass, CalendarClock, Database, FileUp, Home, Landmark, LineChart, Menu, PieChart, Plus, Sparkles, Target, Wallet, WalletCards, X,
  type LucideIcon,
} from "lucide-react";
import { AddTransactionModal } from "./AddTransactionModal";
import { AiDrawer } from "./AiDrawer";
import { LEDGER_CHANGED, announceLedgerChange } from "./useLedger";

type NavItem = { href: string; label: string; icon: LucideIcon };

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Money",
    items: [
      { href: "/", label: "Home", icon: Home },
      { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
      { href: "/budgets", label: "Budgets", icon: WalletCards },
      { href: "/recurring", label: "Recurring", icon: CalendarClock },
      { href: "/spending", label: "Spending", icon: PieChart },
      { href: "/goals", label: "Goals", icon: Target },
    ],
  },
  {
    label: "Wealth",
    items: [
      { href: "/advisor", label: "Advisor", icon: Compass },
      { href: "/net-worth", label: "Net Worth", icon: Landmark },
      { href: "/projection", label: "Projection", icon: LineChart },
      { href: "/cash-flow", label: "Paycheck Planner", icon: Wallet },
      { href: "/real-estate", label: "Deal Analyzer", icon: Building2 },
    ],
  },
  { label: "Data", items: [{ href: "/import", label: "Import statements", icon: FileUp }] },
];

const TABS: NavItem[] = [GROUPS[0].items[0], GROUPS[0].items[1], GROUPS[0].items[2], GROUPS[0].items[3]];

const isActive = (href: string, pathname: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [aiOpen, setAiOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [review, setReview] = useState(0);

  // review-queue badge; refreshed on navigation and whenever a page writes to the ledger
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/transactions")
        .then((r) => (r.ok ? r.json() : { transactions: [] }))
        .then((j: { transactions: { reviewed: boolean }[] }) => alive && setReview(j.transactions.filter((t) => !t.reviewed).length))
        .catch(() => {});
    load();
    window.addEventListener(LEDGER_CHANGED, load);
    return () => {
      alive = false;
      window.removeEventListener(LEDGER_CHANGED, load);
    };
  }, [pathname]);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-rail md:flex">
        <Brand />
        <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-5 [scrollbar-width:none]">
          {GROUPS.map((g) => (
            <div key={g.label} className="flex flex-col gap-1">
              <div className="px-3 pb-1 eyebrow">{g.label}</div>
              {g.items.map((item) => (
                <NavLink key={item.href} item={item} active={isActive(item.href, pathname)} badge={item.href === "/transactions" ? review : 0} />
              ))}
            </div>
          ))}
        </nav>
        <div className="flex flex-col gap-3 border-t border-line px-3 pb-4 pt-4">
          <button
            onClick={() => setAiOpen(true)}
            className="card glow-border group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:-translate-y-0.5"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-accent/25 to-violet/25 text-[#a5b4fc] transition-transform group-hover:rotate-12 group-hover:scale-110">
              <Sparkles size={15} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-fg">AI Financial Analyst</span>
              <span className="block truncate text-[11.5px] text-muted">Audit your spending</span>
            </span>
          </button>
          <div className="flex items-center gap-2 px-3 text-[11px] text-dim" title="data/patel-advisor.db">
            <Database size={12} className="shrink-0" />
            <span className="truncate">Stored locally · data/patel-advisor.db</span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur-md md:px-8">
          <div className="md:hidden">
            <Brand compact />
          </div>
          <div className="hidden items-center gap-2 text-[12.5px] text-muted md:flex">
            <span className="relative flex h-2 w-2">
              <span className="live-dot relative h-2 w-2 rounded-full bg-pos" />
            </span>
            Synced locally
            <span className="text-dim">·</span>
            <Today />
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAiOpen(true)}
              aria-label="Ask the analyst"
              className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-muted transition-colors hover:bg-white/[0.05] hover:text-fg"
            >
              <Sparkles size={15} className="text-[#a5b4fc]" />
              <span className="hidden sm:inline">Ask the analyst</span>
            </button>
            <button
              onClick={() => setAdding(true)}
              className="btn-gradient inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-[13px] font-medium text-white transition active:scale-[0.97]"
            >
              <Plus size={15} strokeWidth={2.25} />
              <span className="hidden sm:inline">Add transaction</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-28 pt-8 md:px-10 md:pb-12">{children}</main>
      </div>

      {/* mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Primary">
        {TABS.map((item) => {
          const active = isActive(item.href, pathname);
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] ${active ? "text-fg" : "text-dim"}`}>
              <Icon size={19} strokeWidth={active ? 2.2 : 1.8} className={active ? "text-accent" : ""} />
              {item.label}
              {item.href === "/transactions" && review > 0 && <span className="num absolute right-[22%] top-1.5 rounded-full bg-accent px-1 text-[9px] text-white">{review}</span>}
            </Link>
          );
        })}
        <button onClick={() => setMoreOpen(true)} className="flex flex-col items-center gap-1 py-2.5 text-[11px] text-dim">
          <Menu size={19} strokeWidth={1.8} />
          More
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line-strong bg-panel p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13px] font-medium">All sections</span>
              <button onClick={() => setMoreOpen(false)} aria-label="Close" className="text-muted">
                <X size={18} />
              </button>
            </div>
            {GROUPS.map((g) => (
              <div key={g.label} className="mb-3">
                <div className="px-1 pb-1.5 eyebrow">{g.label}</div>
                <div className="grid grid-cols-3 gap-2">
                  {g.items.map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMoreOpen(false)}
                      className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center text-[11px] ${isActive(href, pathname) ? "border-accent/60 bg-accent/10 text-fg" : "border-line bg-panel-2 text-muted"}`}
                    >
                      <Icon size={18} />
                      {label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <AiDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
      <AddTransactionModal open={adding} onClose={() => setAdding(false)} onSaved={announceLedgerChange} />
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className={`flex items-center gap-3 ${compact ? "" : "h-16 shrink-0 border-b border-line px-6"}`}>
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-cyan via-accent to-violet text-[14px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_4px_14px_-4px_rgba(99,102,241,0.7)]">P</div>
      <div className="leading-tight">
        <div className="text-[14px] font-semibold tracking-[-0.01em]">Patel&rsquo;s</div>
        <div className="text-[11px] text-muted">Financial AI Advisor</div>
      </div>
    </Link>
  );
}

function NavLink({ item, active, badge }: { item: NavItem; active: boolean; badge: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={`relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] transition-colors ${
        active ? "bg-gradient-to-r from-accent/[0.16] via-violet/[0.06] to-transparent font-medium text-fg" : "text-muted hover:translate-x-0.5 hover:bg-white/[0.04] hover:text-fg"
      }`}
    >
      {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-gradient-to-b from-cyan to-violet shadow-[0_0_10px_rgba(99,102,241,0.8)]" />}
      <Icon size={16} strokeWidth={1.75} className={active ? "text-accent" : "text-dim"} />
      <span className="flex-1">{item.label}</span>
      {badge > 0 && <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-accent/15 px-1.5 text-[11px] font-medium text-accent">{badge}</span>}
    </Link>
  );
}

function Today() {
  const [text, setText] = useState("");
  useEffect(() => {
    // client-only so server and browser never disagree on the date
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time client clock read
    setText(new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }));
  }, []);
  return <span className="num">{text}</span>;
}
