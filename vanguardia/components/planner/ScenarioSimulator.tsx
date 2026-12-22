"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Briefcase, Car, Home, Lock, Receipt, ShoppingBag, Trash2 } from "lucide-react";
import { NumField, Panel } from "@/components/ui";
import { fmtSignedUsd, fmtUsd } from "@/lib/format";
import { type LifeEvent, type ScenarioSide, fmtDebtFree, runScenario } from "@/lib/planner/scenario";
import { SeeTheMath } from "./SeeTheMath";
import { usePlan } from "./usePlan";

type EditableType = Exclude<LifeEvent["type"], "property">;

const TEMPLATES: Record<EditableType, { label: string; icon: typeof Car; make: (id: string) => LifeEvent }> = {
  car: { label: "Car", icon: Car, make: (id) => ({ id, type: "car", label: "New car", price: 38000, down: 5000, apr: 6.9, termMonths: 60, extraMonthly: 120 }) },
  income: { label: "Pay change", icon: Briefcase, make: (id) => ({ id, type: "income", label: "Raise", annualChange: 10000 }) },
  housing: { label: "Housing", icon: Home, make: (id) => ({ id, type: "housing", label: "Move to a bigger place", monthlyChange: 600, upfront: 4000 }) },
  recurring: { label: "New bill", icon: Receipt, make: (id) => ({ id, type: "recurring", label: "Childcare", monthly: 1200 }) },
  lump: { label: "Big purchase", icon: ShoppingBag, make: (id) => ({ id, type: "lump", label: "Kitchen remodel", amount: 15000 }) },
};

/**
 * "Can I afford this?": stack life events and compare before vs after on cash flow, emergency runway,
 * debt-free date and projected net worth. `fixed` events (e.g. the deal being analyzed) are always included.
 */
export function ScenarioSimulator({ fixed = [], title = "Can I afford this?", subtitle, start = [] }: { fixed?: LifeEvent[]; title?: string; subtitle?: string; start?: EditableType[] }) {
  const { baseline: b, advisor: a } = usePlan();
  const [events, setEvents] = useState<LifeEvent[]>(() => start.map((t, i) => TEMPLATES[t].make(`e${i}`)));
  const all = useMemo(() => [...fixed, ...events], [fixed, events]);
  const r = useMemo(() => (b ? runScenario(b, a, all) : null), [b, a, all]);

  const add = (t: EditableType) => setEvents((ev) => [...ev, TEMPLATES[t].make(`e${Date.now()}`)]);
  const patch = (id: string, p: Partial<LifeEvent>) => setEvents((ev) => ev.map((e) => (e.id === id ? ({ ...e, ...p } as LifeEvent) : e)));
  const remove = (id: string) => setEvents((ev) => ev.filter((e) => e.id !== id));

  return (
    <Panel title={title} subtitle={subtitle ?? "Stack life events and see what they do to your cash flow, safety net, debt-free date and net worth"} bodyClass="p-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(TEMPLATES) as EditableType[]).map((t) => {
              const Icon = TEMPLATES[t].icon;
              return (
                <button key={t} onClick={() => add(t)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-white/[0.03] px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-white/[0.06] hover:text-fg">
                  <Icon size={13} /> {TEMPLATES[t].label}
                </button>
              );
            })}
          </div>
          {fixed.map((e) => (
            <div key={e.id} className="inset flex items-center gap-2 px-3.5 py-2.5 text-[12.5px]">
              <Lock size={12} className="text-dim" />
              <span className="font-medium">{e.label}</span>
              <span className="text-[11px] text-dim">from this page</span>
            </div>
          ))}
          {events.length === 0 && fixed.length === 0 && <p className="py-6 text-center text-[12.5px] text-dim">Add an event above to see its effect.</p>}
          {events.map((e) => (
            <div key={e.id} className="inset space-y-2.5 p-3.5">
              <div className="flex items-center gap-2">
                <input value={e.label} onChange={(x) => patch(e.id, { label: x.target.value })} aria-label="Event name" className="field field-sm min-w-0 flex-1" />
                <button onClick={() => remove(e.id)} aria-label={`Remove ${e.label}`} className="rounded p-1.5 text-dim hover:bg-neg-bg hover:text-neg">
                  <Trash2 size={13} />
                </button>
              </div>
              <EventFields e={e} patch={(p) => patch(e.id, p)} />
            </div>
          ))}
        </div>

        <div className="min-w-0">
          {!r ? (
            <div className="h-[260px] animate-pulse rounded-xl bg-white/[0.03]" />
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="border-b border-line bg-white/[0.02] text-left">
                      <th className="px-4 py-2.5 font-medium text-muted"></th>
                      <th className="px-3 py-2.5 text-right font-medium text-muted">Today</th>
                      <th className="px-3 py-2.5 text-right font-medium text-muted">With events</th>
                      <th className="px-4 py-2.5 text-right font-medium text-muted">Change</th>
                    </tr>
                  </thead>
                  <tbody className="num divide-y divide-line">
                    <Row label="Monthly cash flow" b={r.before} a={r.after} get={(s) => s.cashFlow} fmt={fmtUsd} delta={(d) => `${fmtSignedUsd(d)}/mo`} />
                    <Row label="Cash on hand" b={r.before} a={r.after} get={(s) => s.cash} fmt={fmtUsd} delta={fmtSignedUsd} />
                    <Row label="Emergency runway" b={r.before} a={r.after} get={(s) => s.runway} fmt={(n) => `${n.toFixed(1)} mo`} delta={(d) => `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(1)} mo`} />
                    <tr>
                      <td className="px-4 py-2.5 font-sans text-muted">Debt-free</td>
                      <td className="px-3 py-2.5 text-right">{fmtDebtFree(b!.asOf, r.before.debtFreeMonths)}</td>
                      <td className="px-3 py-2.5 text-right text-fg">{fmtDebtFree(b!.asOf, r.after.debtFreeMonths)}</td>
                      <td className={`px-4 py-2.5 text-right ${debtTone(r.before, r.after)}`}>{debtDelta(r.before, r.after)}</td>
                    </tr>
                    <Row label="Net worth in 5 years" b={r.before} a={r.after} get={(s) => s.netWorth5} fmt={fmtUsd} delta={fmtSignedUsd} />
                    <Row label="Net worth in 10 years" b={r.before} a={r.after} get={(s) => s.netWorth10} fmt={fmtUsd} delta={fmtSignedUsd} />
                  </tbody>
                </table>
              </div>
              <Verdict before={r.before} after={r.after} />
              <div className="mt-3 space-y-2">
                {r.math.map((t) => (
                  <SeeTheMath key={t.id} trace={t} label={t.id === "scenario" ? "See the math" : `Math: ${t.title}`} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}

function Row({ label, b, a, get, fmt, delta }: { label: string; b: ScenarioSide; a: ScenarioSide; get: (s: ScenarioSide) => number; fmt: (n: number) => string; delta: (n: number) => string }) {
  const d = get(a) - get(b);
  const tone = Math.abs(d) < 0.05 ? "text-dim" : d > 0 ? "text-pos" : "text-neg";
  return (
    <tr>
      <td className="px-4 py-2.5 font-sans text-muted">{label}</td>
      <td className="px-3 py-2.5 text-right">{fmt(get(b))}</td>
      <td className="px-3 py-2.5 text-right text-fg">{fmt(get(a))}</td>
      <td className={`px-4 py-2.5 text-right ${tone}`}>{Math.abs(d) < 0.05 ? "—" : delta(d)}</td>
    </tr>
  );
}

function debtDelta(b: ScenarioSide, a: ScenarioSide): string {
  if (a.debtFreeMonths === null) return b.debtFreeMonths === null ? "—" : "Never";
  if (b.debtFreeMonths === null) return "Reachable";
  const d = a.debtFreeMonths - b.debtFreeMonths;
  return d === 0 ? "—" : `${d > 0 ? "+" : "−"}${Math.abs(d)} mo`;
}
function debtTone(b: ScenarioSide, a: ScenarioSide): string {
  if (a.debtFreeMonths === null) return b.debtFreeMonths === null ? "text-dim" : "text-neg";
  if (b.debtFreeMonths === null) return "text-pos";
  const d = a.debtFreeMonths - b.debtFreeMonths;
  return d === 0 ? "text-dim" : d > 0 ? "text-neg" : "text-pos";
}

/** Plain-language verdict from the same numbers: still saving, and still holding a 3-month cushion? */
function Verdict({ before, after }: { before: ScenarioSide; after: ScenarioSide }) {
  const short = after.cash < 0;
  const ok = !short && after.cashFlow > 0 && after.runway >= 3;
  const tight = !short && after.cashFlow > 0 && after.runway < 3;
  const text = short
    ? `Not yet: this needs ${fmtUsd(-after.cash)} more cash than you hold today. Save up first, or put less down.`
    : ok
    ? `Affordable: you still save ${fmtUsd(after.cashFlow)}/mo and keep ${after.runway.toFixed(1)} months of essentials in cash.`
    : tight
      ? `Tight: cash flow stays positive, but your cushion drops to ${after.runway.toFixed(1)} months. Rebuild it before adding more.`
      : `Not yet: this leaves you ${fmtUsd(-after.cashFlow)}/mo short. It only works by drawing down savings.`;
  if (after.cashFlow === before.cashFlow && after.runway === before.runway && after.netWorth10 === before.netWorth10) return null;
  return (
    <div className={`mt-3 flex items-start gap-2 rounded-xl border px-4 py-3 text-[12.5px] leading-relaxed ${ok ? "border-pos/25 bg-pos-bg" : tight ? "border-warn/25 bg-warn-bg" : "border-neg/25 bg-neg-bg"}`}>
      <ArrowRight size={14} className={`mt-0.5 shrink-0 ${ok ? "text-pos" : tight ? "text-warn" : "text-neg"}`} />
      {text}
    </div>
  );
}

function EventFields({ e, patch }: { e: LifeEvent; patch: (p: Partial<LifeEvent>) => void }) {
  const n = (v: number) => Math.max(0, v);
  switch (e.type) {
    case "car":
      return (
        <div className="grid grid-cols-3 gap-2">
          <NumField label="Price" prefix="$" step={1000} value={e.price} onChange={(v) => patch({ price: n(v) })} />
          <NumField label="Down" prefix="$" step={500} value={e.down} onChange={(v) => patch({ down: n(v) })} />
          <NumField label="APR" suffix="%" step={0.1} value={e.apr} onChange={(v) => patch({ apr: n(v) })} />
          <NumField label="Term" suffix="mo" step={12} value={e.termMonths} onChange={(v) => patch({ termMonths: Math.max(1, Math.round(v)) })} />
          <NumField label="Extra costs" prefix="$" suffix="/mo" step={10} value={e.extraMonthly} onChange={(v) => patch({ extraMonthly: n(v) })} />
        </div>
      );
    case "income":
      return (
        <div className="grid grid-cols-2 gap-2">
          <NumField label="Gross change (− for a cut)" prefix="$" suffix="/yr" step={1000} value={e.annualChange} onChange={(v) => patch({ annualChange: v })} />
        </div>
      );
    case "housing":
      return (
        <div className="grid grid-cols-2 gap-2">
          <NumField label="Monthly change (− if cheaper)" prefix="$" suffix="/mo" step={50} value={e.monthlyChange} onChange={(v) => patch({ monthlyChange: v })} />
          <NumField label="Upfront (deposit, moving)" prefix="$" step={500} value={e.upfront} onChange={(v) => patch({ upfront: n(v) })} />
        </div>
      );
    case "recurring":
      return (
        <div className="grid grid-cols-2 gap-2">
          <NumField label="Monthly cost" prefix="$" suffix="/mo" step={25} value={e.monthly} onChange={(v) => patch({ monthly: n(v) })} />
        </div>
      );
    case "lump":
      return (
        <div className="grid grid-cols-2 gap-2">
          <NumField label="One-time cost" prefix="$" step={500} value={e.amount} onChange={(v) => patch({ amount: n(v) })} />
        </div>
      );
    default:
      return null;
  }
}
