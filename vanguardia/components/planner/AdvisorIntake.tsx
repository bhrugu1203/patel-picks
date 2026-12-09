"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Button, NumField, Segmented } from "@/components/ui";
import { SaveState } from "@/components/useSettings";
import type { AdvisorSettings, Debt, DebtKind, Holding } from "@/lib/types";

type Props = {
  value: AdvisorSettings;
  update: (v: AdvisorSettings | ((p: AdvisorSettings) => AdvisorSettings)) => void;
  saving: "idle" | "saving" | "saved";
  onDone?: () => void;
};

const STEPS = ["Household", "Paycheck & taxes", "Accounts", "Debts", "Holdings & coverage"] as const;

const DEBT_KINDS: { value: DebtKind; label: string }[] = [
  { value: "card", label: "Credit card" },
  { value: "auto", label: "Auto loan" },
  { value: "student", label: "Student loan" },
  { value: "personal", label: "Personal loan" },
  { value: "other", label: "Other" },
];

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Guided advisor intake: five short steps that capture what the ledger can't see.
 * Every answer saves as you go; finishing marks the profile complete so the engines stop flagging example values.
 */
export function AdvisorIntake({ value: a, update, saving, onDone }: Props) {
  const [step, setStep] = useState(0);
  const set = <K extends keyof AdvisorSettings>(k: K, v: AdvisorSettings[K]) => update((p) => ({ ...p, [k]: v }));
  const setDebt = (id: string, patch: Partial<Debt>) => set("debts", a.debts.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  const setHolding = (id: string, patch: Partial<Holding>) => set("holdings", a.holdings.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  const last = step === STEPS.length - 1;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between">
          <span className="eyebrow">
            Step {step + 1} of {STEPS.length} · {STEPS[step]}
          </span>
          <SaveState state={saving} />
        </div>
        <div className="mt-2 grid gap-1" style={{ gridTemplateColumns: `repeat(${STEPS.length}, 1fr)` }}>
          {STEPS.map((s, i) => (
            <button
              key={s}
              onClick={() => setStep(i)}
              aria-label={`Go to ${s}`}
              className={`h-1.5 rounded-full transition-colors ${i <= step ? "bg-gradient-to-r from-cyan to-accent" : "bg-white/[0.08] hover:bg-white/[0.14]"}`}
            />
          ))}
        </div>
      </div>

      {step === 0 && (
        <div className="space-y-4">
          <Q label="Tax filing status">
            <Segmented
              value={a.filingStatus}
              onChange={(v) => set("filingStatus", v)}
              options={[
                { value: "single", label: "Single" },
                { value: "mfj", label: "Married, joint" },
                { value: "hoh", label: "Head of household" },
              ]}
            />
          </Q>
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Dependents under 17" value={a.dependents} onChange={(n) => set("dependents", Math.max(0, Math.round(n)))} />
          </div>
          <Q label="How steady is your income?" hint="Sets the emergency-fund target: 3, 6 or 9 months of essentials (+1 with dependents).">
            <Segmented
              value={a.incomeStability}
              onChange={(v) => set("incomeStability", v)}
              options={[
                { value: "stable", label: "Steady salary" },
                { value: "variable", label: "Commission / variable" },
                { value: "uncertain", label: "Uncertain" },
              ]}
            />
          </Q>
          <Q label="Risk tolerance" hint="Sets the long-run return assumed in projections: 5%, 6.5% or 7.5% a year.">
            <Segmented
              value={a.riskTolerance}
              onChange={(v) => set("riskTolerance", v)}
              options={[
                { value: "conservative", label: "Conservative" },
                { value: "balanced", label: "Balanced" },
                { value: "growth", label: "Growth" },
              ]}
            />
          </Q>
        </div>
      )}

      {step === 1 && (
        <div className="grid grid-cols-2 gap-3">
          <NumField label="Federal withheld per paycheck" prefix="$" value={a.fedWithheldPerPaycheck} onChange={(n) => set("fedWithheldPerPaycheck", Math.max(0, n))} />
          <NumField label="State income tax rate" suffix="%" step={0.01} value={a.stateTaxRate} onChange={(n) => set("stateTaxRate", Math.max(0, n))} />
          <NumField label="Your 401(k) contribution" suffix="% of pay" step={0.5} value={a.contrib401kPct} onChange={(n) => set("contrib401kPct", Math.max(0, n))} />
          <div />
          <NumField label="Employer matches" suffix="% of each $" step={5} value={a.employerMatchPct} onChange={(n) => set("employerMatchPct", Math.max(0, n))} />
          <NumField label="…on contributions up to" suffix="% of pay" step={0.5} value={a.employerMatchLimitPct} onChange={(n) => set("employerMatchLimitPct", Math.max(0, n))} />
          <p className="col-span-2 text-[11.5px] leading-relaxed text-dim">Find these on a recent pay stub (federal withholding) and your benefits portal (match formula). Gross salary comes from your ledger.</p>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <Toggle label="Enrolled in an HSA-eligible (high-deductible) health plan" checked={a.hsaEligible} onChange={(v) => set("hsaEligible", v)} />
          {a.hsaEligible && (
            <div className="grid grid-cols-2 gap-3">
              <Q label="HSA coverage">
                <Segmented value={a.hsaCoverage} onChange={(v) => set("hsaCoverage", v)} options={[{ value: "self", label: "Self" }, { value: "family", label: "Family" }]} />
              </Q>
              <NumField label="HSA contributed this year" prefix="$" value={a.hsaYtd} onChange={(n) => set("hsaYtd", Math.max(0, n))} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <NumField label="IRA contributed this year" prefix="$" value={a.rothIraYtd} onChange={(n) => set("rothIraYtd", Math.max(0, n))} />
            <NumField label="Interest rate on your cash" suffix="% APY" step={0.05} value={a.cashApy} onChange={(n) => set("cashApy", Math.max(0, n))} />
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <p className="text-[11.5px] leading-relaxed text-dim">Every non-mortgage debt. The rate drives the payoff order, so use the APR from your statement.</p>
          {a.debts.map((d) => (
            <div key={d.id} className="inset space-y-2.5 p-3">
              <div className="flex items-center gap-2">
                <input value={d.name} onChange={(e) => setDebt(d.id, { name: e.target.value })} aria-label="Debt name" className="field field-sm min-w-0 flex-1" />
                <select value={d.kind} onChange={(e) => setDebt(d.id, { kind: e.target.value as DebtKind })} aria-label="Debt type" className="field field-sm w-32">
                  {DEBT_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
                <button onClick={() => set("debts", a.debts.filter((x) => x.id !== d.id))} aria-label={`Remove ${d.name}`} className="rounded p-1.5 text-dim hover:bg-neg-bg hover:text-neg">
                  <Trash2 size={13} />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <NumField label="Balance" prefix="$" value={d.balance} onChange={(n) => setDebt(d.id, { balance: Math.max(0, n) })} />
                <NumField label="APR" suffix="%" step={0.01} value={d.apr} onChange={(n) => setDebt(d.id, { apr: Math.max(0, n) })} />
                <NumField label="Minimum" prefix="$" value={d.minPayment} onChange={(n) => setDebt(d.id, { minPayment: Math.max(0, n) })} />
              </div>
            </div>
          ))}
          <Button onClick={() => set("debts", [...a.debts, { id: uid("d"), name: "New debt", kind: "card", balance: 0, apr: 0, minPayment: 0 }])}>
            <Plus size={13} /> Add debt
          </Button>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-5">
          <div className="space-y-3">
            <p className="text-[11.5px] leading-relaxed text-dim">Investment funds and their expense ratio (on the fund&rsquo;s fact sheet). Used only to spot fee drag.</p>
            {a.holdings.map((h) => (
              <div key={h.id} className="flex items-end gap-2">
                <label className="min-w-0 flex-1">
                  <span className="text-[11.5px] text-muted">Fund</span>
                  <input value={h.name} onChange={(e) => setHolding(h.id, { name: e.target.value })} className="field field-sm mt-1.5 w-full" />
                </label>
                <div className="w-28">
                  <NumField label="Balance" prefix="$" value={h.balance} onChange={(n) => setHolding(h.id, { balance: Math.max(0, n) })} />
                </div>
                <div className="w-24">
                  <NumField label="Fee" suffix="%" step={0.01} value={h.expenseRatio} onChange={(n) => setHolding(h.id, { expenseRatio: Math.max(0, n) })} />
                </div>
                <button onClick={() => set("holdings", a.holdings.filter((x) => x.id !== h.id))} aria-label={`Remove ${h.name}`} className="mb-1.5 rounded p-1.5 text-dim hover:bg-neg-bg hover:text-neg">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <Button onClick={() => set("holdings", [...a.holdings, { id: uid("h"), name: "New fund", balance: 0, expenseRatio: 0.05 }])}>
              <Plus size={13} /> Add holding
            </Button>
          </div>
          <div>
            <div className="mb-2 text-[12px] text-muted">Protection in place</div>
            <div className="grid grid-cols-2 gap-2">
              <Toggle label="Term life insurance" checked={a.coverage.lifeInsurance} onChange={(v) => set("coverage", { ...a.coverage, lifeInsurance: v })} />
              <Toggle label="Disability insurance" checked={a.coverage.disability} onChange={(v) => set("coverage", { ...a.coverage, disability: v })} />
              <Toggle label="Will / estate plan" checked={a.coverage.will} onChange={(v) => set("coverage", { ...a.coverage, will: v })} />
              <Toggle label="Beneficiaries up to date" checked={a.coverage.beneficiaries} onChange={(v) => set("coverage", { ...a.coverage, beneficiaries: v })} />
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-line pt-4">
        <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          <ChevronLeft size={14} /> Back
        </Button>
        {last ? (
          <Button
            variant="primary"
            onClick={() => {
              set("intakeComplete", true);
              onDone?.();
            }}
          >
            <Check size={14} /> {a.intakeComplete ? "Done" : "Finish profile"}
          </Button>
        ) : (
          <Button variant="primary" onClick={() => setStep((s) => s + 1)}>
            Next <ChevronRight size={14} />
          </Button>
        )}
      </div>
    </div>
  );
}

function Q({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-[11.5px] text-muted">{label}</div>
      <div className="flex flex-wrap">{children}</div>
      {hint && <p className="mt-1.5 text-[11px] leading-relaxed text-dim">{hint}</p>}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[12.5px] transition-colors ${checked ? "border-accent/40 bg-accent/[0.08] text-fg" : "border-line text-muted hover:border-line-strong"}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${checked ? "border-accent bg-accent text-white" : "border-line-strong"}`}>{checked && <Check size={11} strokeWidth={3} />}</span>
      {label}
    </label>
  );
}
