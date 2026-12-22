"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Loader2,
  RefreshCw,
  Sparkles,
  UserCog,
  X,
} from "lucide-react";
import { AdvisorIntake } from "@/components/planner/AdvisorIntake";
import { SeeTheMath } from "@/components/planner/SeeTheMath";
import { Segmented } from "@/components/ui";
import { usePersistedSettings } from "@/components/useSettings";
import { fmtPct, fmtUsd, fmtX } from "@/lib/format";
import type {
  AdvisorSettings,
  InsightReport,
  InsightSeverity,
} from "@/lib/types";

const SEV: Record<
  InsightSeverity,
  { icon: typeof CheckCircle2; cls: string; label: string }
> = {
  positive: {
    icon: CheckCircle2,
    cls: "text-pos border-pos/25 bg-pos-bg",
    label: "Healthy",
  },
  watch: {
    icon: Eye,
    cls: "text-warn border-warn/25 bg-warn-bg",
    label: "Watch",
  },
  critical: {
    icon: AlertTriangle,
    cls: "text-neg border-neg/25 bg-neg-bg",
    label: "Critical",
  },
};

export function AiDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [report, setReport] = useState<InsightReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"analysis" | "profile">("analysis");
  const advisor = usePersistedSettings("advisor");
  const [dirty, setDirty] = useState(false);
  const traces = useMemo(
    () => new Map((report?.traces ?? []).map((t) => [t.id, t])),
    [report],
  );

  const updateProfile = (
    next: AdvisorSettings | ((p: AdvisorSettings) => AdvisorSettings),
  ) => {
    setDirty(true);
    advisor.update(next);
  };

  async function run() {
    setLoading(true);
    try {
      const r = await fetch("/api/insights", { method: "POST" });
      setReport(await r.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- run the audit the first time the drawer opens
    if (open && !report && !loading) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // once profile edits have been written, re-run the analysis the next time the Analysis tab is showing
  useEffect(() => {
    if (
      open &&
      dirty &&
      tab === "analysis" &&
      advisor.saving !== "saving" &&
      !loading
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- re-run after the saved profile changes
      setDirty(false);
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, dirty, tab, advisor.saving]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  const m = report?.metrics;

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={onClose}
      />
      <aside
        aria-label="AI Financial Analyst"
        aria-hidden={!open}
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-[480px] flex-col border-l border-line-strong bg-panel shadow-2xl transition-transform duration-200 ${open ? "translate-x-0" : "translate-x-full"}`}
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-accent" />
            <div>
              <div className="text-[13px] font-medium">
                AI Financial Analyst
              </div>
              <div className="text-[11px] text-dim">
                {report
                  ? report.source === "claude"
                    ? `Claude · ${report.model}`
                    : "Built from your planning engines"
                  : "Analyzing your ledger…"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={run}
              hidden={tab !== "analysis"}
              disabled={loading}
              aria-label="Re-run analysis"
              className="rounded p-1.5 text-muted hover:bg-panel-2 hover:text-fg disabled:opacity-40"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              onClick={onClose}
              aria-label="Close"
              className="rounded p-1.5 text-muted hover:bg-panel-2 hover:text-fg"
            >
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="border-b border-line px-5 py-2.5">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "analysis", label: "Analysis" },
              {
                value: "profile",
                label: advisor.value.intakeComplete
                  ? "Profile"
                  : "Profile · set up",
              },
            ]}
          />
        </div>

        {tab === "profile" ? (
          <div className="flex-1 overflow-y-auto px-5 py-4">
            <p className="mb-4 text-[12px] leading-relaxed text-muted">
              Your answers feed the tax, waterfall, health and stress engines.
              The analysis re-runs when you go back to it.
            </p>
            {advisor.loaded ? (
              <AdvisorIntake
                value={advisor.value}
                update={updateProfile}
                saving={advisor.saving}
                onDone={() => setTab("analysis")}
              />
            ) : (
              <div className="h-64 animate-pulse rounded-xl bg-white/[0.03]" />
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {advisor.loaded && !advisor.value.intakeComplete && (
              <button
                onClick={() => setTab("profile")}
                className="mb-4 flex w-full items-start gap-2.5 rounded-xl border border-accent/30 bg-accent/[0.07] px-3.5 py-3 text-left text-[12px] leading-relaxed hover:border-accent/50"
              >
                <UserCog size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <span className="font-medium text-fg">
                    Answer five quick questions
                  </span>
                  <span className="block text-muted">
                    Filing status, 401(k) match, debts and coverage. Until then
                    the plan runs on defaults.
                  </span>
                </span>
              </button>
            )}
            {loading && !report && (
              <div className="flex items-center gap-2 py-10 text-[12.5px] text-muted">
                <Loader2 size={14} className="animate-spin" /> Crunching savings
                rate, reserves, leverage and allocation drift…
              </div>
            )}
            {report && m && (
              <div className={`space-y-6 ${loading ? "opacity-50" : ""}`}>
                {report.note && (
                  <div className="inset px-3 py-2 text-[12px] text-muted">
                    {report.note}
                  </div>
                )}
                <p className="text-[14px] leading-relaxed">{report.headline}</p>

                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Savings rate" value={fmtPct(m.savingsRate)} />
                  <Stat
                    label="Emergency fund"
                    value={`${m.emergencyFundMonths.toFixed(1)} mo`}
                  />
                  <Stat label="DTI" value={fmtPct(m.dti)} />
                  <Stat label="Deal DSCR" value={fmtX(m.deal.dscr)} />
                  <Stat label="Free cash flow" value={fmtUsd(m.freeCashFlow)} />
                  <Stat
                    label="Equities drift"
                    value={`${(m.allocation.equities - m.targetAllocation.equities).toFixed(1)} pts`}
                  />
                </div>

                <div>
                  <h3 className="mb-2 eyebrow">Observations</h3>
                  <ul className="space-y-2">
                    {report.observations.map((o, i) => {
                      const s = SEV[o.severity] ?? SEV.watch;
                      const Icon = s.icon;
                      return (
                        <li key={i} className="inset p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-medium">
                              {o.title}
                            </span>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${s.cls}`}
                            >
                              <Icon size={10} /> {s.label}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                            {o.detail}
                          </p>
                          {o.mathRef && traces.get(o.mathRef) && (
                            <div className="mt-2">
                              <SeeTheMath trace={traces.get(o.mathRef)!} />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {report.actions.length > 0 && (
                  <div>
                    <h3 className="mb-2 eyebrow">Recommended actions</h3>
                    <ol className="space-y-1.5">
                      {report.actions.map((a, i) => (
                        <li
                          key={i}
                          className="flex gap-2.5 text-[12.5px] leading-relaxed"
                        >
                          <span className="num mt-px text-accent">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span>{a}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                <p className="border-t border-line pt-3 text-[11px] leading-relaxed text-dim">
                  Every figure comes from deterministic engines; the AI only
                  explains them. No products, providers or affiliates are ever
                  recommended. Educational analysis of your own numbers, not
                  personalized investment advice. Metrics as of {m.asOf}.
                </p>
              </div>
            )}
          </div>
        )}
      </aside>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="inset px-3 py-2">
      <div className="eyebrow">{label}</div>
      <div className="num mt-0.5 text-[13.5px]">{value}</div>
    </div>
  );
}
