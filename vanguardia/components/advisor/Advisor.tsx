"use client";

import { useMemo, useState } from "react";
import { ClipboardList, ShieldCheck, UserCog } from "lucide-react";
import { Button, Modal, PageHeader, Skeleton } from "@/components/ui";
import { SaveState } from "@/components/useSettings";
import { AdvisorIntake } from "@/components/planner/AdvisorIntake";
import { DebtPanel } from "@/components/planner/DebtPanel";
import { HealthPanel, NudgesPanel } from "@/components/planner/HealthPanel";
import { StressPanel } from "@/components/planner/StressPanel";
import { WaterfallPanel } from "@/components/planner/WaterfallPanel";
import { usePlan } from "@/components/planner/usePlan";
import { healthReport } from "@/lib/planner/health";
import { buildWaterfall } from "@/lib/planner/waterfall";

export function Advisor() {
  const { baseline: b, goals, advisor, updateAdvisor, saving, ready } = usePlan();
  const [lump, setLump] = useState(0);
  const [extra, setExtra] = useState<number | null>(null);
  const [intakeOpen, setIntakeOpen] = useState(false);

  const w = useMemo(() => (b ? buildWaterfall(b, advisor, goals, lump) : null), [b, advisor, goals, lump]);
  const health = useMemo(() => (b ? healthReport(b, advisor) : null), [b, advisor]);
  // default the debt slider to what the waterfall already routes to debt, else a modest $200
  const debtStep = w?.steps.find((s) => s.id === "high-debt");
  const extraValue = extra ?? Math.round(debtStep && debtStep.monthly > 0 ? debtStep.monthly : 200);

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow="Planning"
        title="Advisor"
        description="A fiduciary-style plan from your own numbers. Every figure comes from a deterministic calculation you can open and check. No products, no affiliates, no sponsored picks."
        right={
          <div className="flex items-center gap-3">
            <SaveState state={saving} />
            <Button onClick={() => setIntakeOpen(true)}>
              <UserCog size={14} /> {advisor.intakeComplete ? "Edit profile" : "Set up profile"}
            </Button>
          </div>
        }
      />

      {ready && !advisor.intakeComplete && (
        <div className="card glow-border flex flex-col gap-3 rounded-2xl px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-accent/25 to-violet/25 text-[#a5b4fc]">
              <ClipboardList size={16} />
            </span>
            <div>
              <div className="text-[13.5px] font-medium">These results use example debts, holdings and tax details</div>
              <p className="mt-0.5 text-[12.5px] text-muted">Two minutes of answers (filing status, match, debts, coverage) makes every number below yours.</p>
            </div>
          </div>
          <Button variant="primary" onClick={() => setIntakeOpen(true)}>
            Start intake
          </Button>
        </div>
      )}

      {!b || !w || !health ? (
        <div className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <Skeleton className="h-[420px]" />
            <Skeleton className="h-[420px]" />
          </div>
          <Skeleton className="h-[560px]" />
        </div>
      ) : (
        <>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <HealthPanel report={health} />
            <NudgesPanel report={health} />
          </div>

          <WaterfallPanel w={w} lump={lump} onLump={setLump} />

          <DebtPanel debts={advisor.debts} asOf={b.asOf} extra={extraValue} onExtra={setExtra} maxExtra={Math.max(0, b.surplus)} />

          <StressPanel b={b} />

          <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-dim">
            <ShieldCheck size={13} className="mt-0.5 shrink-0" />
            Educational planning from your own data using {new Date(b.asOf).getFullYear()} federal tax figures, not individualized investment, tax or legal advice. Baseline uses the
            trailing three full months ({b.window.join(", ")}).
          </p>
        </>
      )}

      <Modal open={intakeOpen} onClose={() => setIntakeOpen(false)} title="Advisor intake" wide>
        <AdvisorIntake value={advisor} update={updateAdvisor} saving={saving} onDone={() => setIntakeOpen(false)} />
      </Modal>
    </div>
  );
}
