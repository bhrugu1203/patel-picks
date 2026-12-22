"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, NumField, PageHeader, ProgressBar, Skeleton } from "@/components/ui";
import { SaveState, usePersistedSettings } from "@/components/useSettings";
import { fmtUsd } from "@/lib/format";
import type { Goal } from "@/lib/types";

const COLORS = ["#338ced", "#00a888", "#e76624", "#9887ef", "#d28e05", "#e24d8b"];

function eta(g: Goal): string {
  const left = g.target - g.saved;
  if (left <= 0) return "Reached";
  if (g.monthly <= 0) return "Add a monthly amount to get a date";
  const months = Math.ceil(left / g.monthly);
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return `${d.toLocaleDateString("en-US", { month: "short", year: "numeric" })} · ${months} mo`;
}

export function Goals() {
  const { value, update, saving, loaded } = usePersistedSettings("goals");
  const [editing, setEditing] = useState<string | null>(null);
  if (!loaded) return <Skeleton className="h-[400px]" />;

  const goals = value.goals;
  const set = (id: string, patch: Partial<Goal>) => update((p) => ({ goals: p.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
  const add = () => {
    const id = `g-${Date.now()}`;
    update((p) => ({ goals: [...p.goals, { id, name: "New goal", target: 5000, saved: 0, monthly: 200, color: COLORS[p.goals.length % COLORS.length] }] }));
    setEditing(id);
  };
  const totalSaved = goals.reduce((s, g) => s + Math.min(g.saved, g.target), 0);
  const totalTarget = goals.reduce((s, g) => s + g.target, 0);
  const monthly = goals.reduce((s, g) => s + (g.saved < g.target ? g.monthly : 0), 0);

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow="Goals"
        title="Savings goals"
        description="Set a target and a monthly contribution to see when you'll get there."
        right={
          <div className="flex items-center gap-3">
            <SaveState state={saving} />
            <Button variant="primary" onClick={add}>
              <Plus size={13} /> New goal
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card card-hover rounded-2xl p-5">
          <div className="text-[12px] font-medium text-muted">Saved toward goals</div>
          <div className="num mt-3 text-[28px] font-semibold leading-none tracking-[-0.02em]">{fmtUsd(totalSaved)}</div>
          <div className="mb-3 mt-1.5 text-[11px] text-dim">of {fmtUsd(totalTarget)}</div>
          <ProgressBar value={totalTarget ? totalSaved / totalTarget : 0} label="All goals progress" />
        </div>
        <div className="card card-hover rounded-2xl p-5">
          <div className="text-[12px] font-medium text-muted">Monthly contributions</div>
          <div className="num mt-3 text-[28px] font-semibold leading-none tracking-[-0.02em]">{fmtUsd(monthly)}</div>
          <div className="mt-1.5 text-[11px] text-dim">across active goals</div>
        </div>
        <div className="card card-hover rounded-2xl p-5">
          <div className="text-[12px] font-medium text-muted">Active goals</div>
          <div className="num mt-3 text-[28px] font-semibold leading-none tracking-[-0.02em]">{goals.filter((g) => g.saved < g.target).length}</div>
          <div className="mt-1.5 text-[11px] text-dim">{goals.filter((g) => g.saved >= g.target).length} completed</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {goals.map((g) => {
          const pct = g.target ? g.saved / g.target : 0;
          const isEditing = editing === g.id;
          return (
            <section key={g.id} className="group card card-hover rounded-2xl p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Ring value={pct} color={g.color} />
                  <div>
                    {isEditing ? (
                      <input
                        value={g.name}
                        onChange={(e) => set(g.id, { name: e.target.value })}
                        className="field field-sm text-[14px]"
                        aria-label="Goal name"
                      />
                    ) : (
                      <div className="text-[14px] font-medium">{g.name}</div>
                    )}
                    <div className="mt-0.5 text-[11.5px] text-dim">{eta(g)}</div>
                  </div>
                </div>
                <div className="flex gap-1 opacity-60 group-hover:opacity-100">
                  <button onClick={() => setEditing(isEditing ? null : g.id)} className="rounded p-1.5 text-muted hover:bg-panel-2 hover:text-fg" aria-label={`Edit ${g.name}`}>
                    <Pencil size={13} />
                  </button>
                  <button onClick={() => update((p) => ({ goals: p.goals.filter((x) => x.id !== g.id) }))} className="rounded p-1.5 text-muted hover:bg-panel-2 hover:text-neg" aria-label={`Delete ${g.name}`}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <div className="mt-4">
                <ProgressBar value={pct} color={g.color} height={8} label={`${g.name} progress`} />
                <div className="num mt-1.5 flex justify-between text-[11.5px]">
                  <span>{fmtUsd(g.saved)}</span>
                  <span className="text-dim">{fmtUsd(g.target)}</span>
                </div>
              </div>
              {isEditing ? (
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <NumField label="Saved" prefix="$" value={g.saved} onChange={(n) => set(g.id, { saved: Math.max(0, n) })} step={50} />
                  <NumField label="Target" prefix="$" value={g.target} onChange={(n) => set(g.id, { target: Math.max(0, n) })} step={100} />
                  <NumField label="Monthly" prefix="$" value={g.monthly} onChange={(n) => set(g.id, { monthly: Math.max(0, n) })} step={25} />
                  <div className="col-span-3 flex flex-wrap gap-1.5 pt-1">
                    {COLORS.map((c) => (
                      <button key={c} onClick={() => set(g.id, { color: c })} aria-label={`Color ${c}`} className={`h-5 w-5 rounded-full ${g.color === c ? "ring-2 ring-fg ring-offset-2 ring-offset-panel" : ""}`} style={{ background: c }} />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[12px]">
                  <span className="text-muted">
                    <span className="num text-fg">{fmtUsd(g.monthly)}</span>/mo
                  </span>
                  <div className="flex gap-1.5">
                    {[50, 100, 250].map((n) => (
                      <button key={n} onClick={() => set(g.id, { saved: g.saved + n })} className="num h-7 rounded-md border border-line bg-white/[0.03] px-2.5 text-[11.5px] font-medium text-muted transition-colors hover:border-line-strong hover:bg-white/[0.06] hover:text-fg">
                        +{n}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Ring({ value, color }: { value: number; color: string }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const v = Math.min(Math.max(value, 0), 1);
  return (
    <svg width={44} height={44} viewBox="0 0 44 44" aria-hidden>
      <circle cx={22} cy={22} r={r} fill="none" stroke="var(--color-line)" strokeWidth={4} />
      <circle cx={22} cy={22} r={r} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} transform="rotate(-90 22 22)" />
      <text x={22} y={22} textAnchor="middle" dominantBaseline="central" fontSize={10} fill="var(--color-fg)">
        {Math.round(v * 100)}
      </text>
    </svg>
  );
}
