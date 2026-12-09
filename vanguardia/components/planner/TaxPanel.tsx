"use client";

import { useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { NumField, Panel } from "@/components/ui";
import { fmtPct, fmtUsd } from "@/lib/format";
import { LIMITS, STATUS_LABEL, TAX_YEAR, checkWithholding, estimateTaxes } from "@/lib/planner/tax";
import { SeeTheMath } from "./SeeTheMath";
import { usePlan } from "./usePlan";

const BRACKET_COLORS = ["#1e3a5f", "#22507f", "#2a6aa8", "#338ced", "#6366f1", "#8b5cf6", "#a855f7"];

/** Take-home, bracket breakdown and withholding accuracy for the Paycheck Planner. */
export function TaxPanel({ periods, enteredTakeHome }: { periods: number; enteredTakeHome: number }) {
  const { baseline: b, advisor: a, updateAdvisor } = usePlan();

  const tax = useMemo(() => {
    if (!b) return null;
    const gross = b.grossAnnualIncome;
    return estimateTaxes({
      gross,
      status: a.filingStatus,
      dependents: a.dependents,
      pretax401k: Math.min(LIMITS.employee401k, (gross * a.contrib401kPct) / 100),
      pretaxHsa: a.hsaEligible ? a.hsaYtd : 0,
      stateRate: a.stateTaxRate,
      periods,
    });
  }, [b, a, periods]);
  const wh = useMemo(() => (tax ? checkWithholding(tax.federal, a.fedWithheldPerPaycheck, periods) : null), [tax, a.fedWithheldPerPaycheck, periods]);

  if (!b || !tax || !wh) return <div className="card h-[360px] animate-pulse rounded-2xl" />;

  const drift = enteredTakeHome > 0 ? (enteredTakeHome - tax.takeHomePerCheck) / tax.takeHomePerCheck : 0;
  const taxedSlices = tax.slices.filter((s) => s.taxed > 0);
  const ok = wh.status === "on-track";

  return (
    <Panel
      title="Taxes & withholding"
      subtitle={
        <span>
          {TAX_YEAR} federal brackets · {STATUS_LABEL[a.filingStatus]} · {fmtUsd(b.grossAnnualIncome)} gross ·{" "}
          <Link href="/advisor" className="text-accent hover:underline">
            edit profile
          </Link>
        </span>
      }
      bodyClass="p-6"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
            <Stat label="Est. take-home / check" value={fmtUsd(tax.takeHomePerCheck)} />
            <Stat label="Federal tax / yr" value={fmtUsd(tax.federal)} />
            <Stat label="Marginal bracket" value={fmtPct(tax.marginal, 0)} hint={`+${a.stateTaxRate}% state`} />
            <Stat label="Effective federal" value={fmtPct(tax.effective)} />
          </div>

          <div>
            <div className="mb-2 flex items-baseline justify-between text-[12px]">
              <span className="text-muted">Where your taxable income lands</span>
              <span className="num text-dim">{fmtUsd(tax.taxable)} taxable</span>
            </div>
            <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
              {taxedSlices.map((s, i) => (
                <div key={s.rate} style={{ flex: s.taxed, background: BRACKET_COLORS[i] }} title={`${fmtPct(s.rate, 0)} on ${fmtUsd(s.taxed)}`} />
              ))}
            </div>
            <ul className="num mt-3 space-y-1 text-[12px]">
              {taxedSlices.map((s, i) => (
                <li key={s.rate} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-muted">
                    <span className="h-2 w-2 rounded-sm" style={{ background: BRACKET_COLORS[i] }} />
                    {fmtPct(s.rate, 0)} on {fmtUsd(s.taxed)}
                  </span>
                  <span className="text-fg">{fmtUsd(s.tax)}</span>
                </li>
              ))}
            </ul>
          </div>
          <SeeTheMath trace={tax.math} />
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Federal withheld per paycheck" prefix="$" value={a.fedWithheldPerPaycheck} onChange={(n) => updateAdvisor((p) => ({ ...p, fedWithheldPerPaycheck: Math.max(0, n) }))} />
            <div className="inset px-3.5 py-2.5">
              <div className="text-[11.5px] text-muted">Withheld this year</div>
              <div className="num mt-1 text-[15px] font-semibold">{fmtUsd(wh.withheldAnnual)}</div>
            </div>
          </div>
          <div className={`rounded-xl border px-4 py-3.5 ${ok ? "border-pos/25 bg-pos-bg" : "border-warn/25 bg-warn-bg"}`}>
            <div className="flex items-start gap-2.5">
              {ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-pos" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" />}
              <div className="min-w-0 text-[12.5px]">
                <div className="font-medium text-fg">{ok ? "Withholding is on track" : wh.status === "over" ? "Over-withholding" : "Under-withholding"}</div>
                <p className="mt-0.5 leading-relaxed text-muted">{wh.math.result}</p>
                {wh.math.impact && <p className="mt-1.5 leading-relaxed text-fg">{wh.math.impact}</p>}
              </div>
            </div>
            <div className="mt-2.5">
              <SeeTheMath trace={wh.math} />
            </div>
          </div>
          {Math.abs(drift) > 0.05 && (
            <div className="flex items-start gap-2.5 rounded-xl border border-line px-4 py-3 text-[12px] leading-relaxed text-muted">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" />
              <span>
                Your allocator uses <span className="num text-fg">{fmtUsd(enteredTakeHome)}</span> per check, {Math.abs(drift * 100).toFixed(0)}% {drift > 0 ? "above" : "below"} the{" "}
                <span className="num text-fg">{fmtUsd(tax.takeHomePerCheck)}</span> estimate. Other payroll deductions (health premiums, Roth 401(k), ESPP) usually explain the gap; check a recent stub.
              </span>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="inset px-3.5 py-3">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="num mt-1 text-[16px] font-semibold">{value}</div>
      {hint && <div className="text-[10.5px] text-dim">{hint}</div>}
    </div>
  );
}
