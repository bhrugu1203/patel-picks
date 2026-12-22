"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Landmark, PiggyBank, Scale, TrendingUp } from "lucide-react";
import { DeltaBadge, KpiCard, PageHeader } from "@/components/ui";
import { fmtMonth, fmtPct, fmtSignedPct, fmtSignedUsd, fmtUsd } from "@/lib/format";
import type { Kpis, Snapshot } from "@/lib/types";
import { NetWorthChart } from "./NetWorthChart";
import { AllocationDonut } from "./AllocationDonut";

const pts = (n: number) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(1)} pts`;

export function Overview() {
  const [data, setData] = useState<{ kpis: Kpis; snapshots: Snapshot[] } | null>(null);

  const load = useCallback(async () => {
    const o = await fetch("/api/overview").then((r) => r.json());
    setData(o);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    load();
  }, [load]);

  if (!data) return <Skeleton />;
  const { kpis, snapshots } = data;
  const last = snapshots[snapshots.length - 1];

  return (
    <div className="page-enter space-y-6">
      <PageHeader eyebrow="Wealth" title="Net Worth" description={`Marked to ${last ? new Date(last.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—"}. Cash-flow KPIs use the last full month (${fmtMonth(kpis.freeCashFlow.month)}).`} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Total Net Worth"
          icon={<Landmark size={14} />}
          value={fmtUsd(kpis.netWorth.value)}
          sub="Assets less liabilities"
          badges={<><DeltaBadge value={kpis.netWorth.mom} label="MoM" format={fmtSignedPct} /><DeltaBadge value={kpis.netWorth.yoy} label="YoY" format={fmtSignedPct} /></>}
        />
        <KpiCard
          label="Monthly Free Cash Flow"
          icon={<Activity size={14} />}
          value={fmtUsd(kpis.freeCashFlow.value)}
          sub={`Inflow − outflow, ${fmtMonth(kpis.freeCashFlow.month)}`}
          badges={<><DeltaBadge value={kpis.freeCashFlow.mom} label="MoM" format={fmtSignedUsd} /><DeltaBadge value={kpis.freeCashFlow.yoy} label="YoY" format={fmtSignedUsd} /></>}
        />
        <KpiCard
          label="Savings Rate"
          icon={<PiggyBank size={14} />}
          value={fmtPct(kpis.savingsRate.value)}
          sub="Free cash flow ÷ total inflow"
          badges={<><DeltaBadge value={kpis.savingsRate.mom} label="MoM" format={pts} /><DeltaBadge value={kpis.savingsRate.yoy} label="YoY" format={pts} /></>}
        />
        <KpiCard
          label="Portfolio YTD Return"
          icon={<TrendingUp size={14} />}
          value={fmtSignedPct(kpis.ytdReturn.value, 2)}
          sub="Time-weighted, equities sleeve"
          badges={<DeltaBadge value={kpis.ytdReturn.priorYear} label="prior yr" format={(n) => fmtSignedPct(n, 1)} />}
        />
        <KpiCard
          label="Debt-to-Income"
          icon={<Scale size={14} />}
          value={fmtPct(kpis.dti.value)}
          sub="Debt service ÷ gross monthly income"
          badges={<><DeltaBadge value={kpis.dti.mom} label="MoM" format={pts} invert /><DeltaBadge value={kpis.dti.yoy} label="YoY" format={pts} invert /></>}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <NetWorthChart snapshots={snapshots} className="xl:col-span-2" />
        <AllocationDonut snapshot={last} />
      </div>

    </div>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="h-12 w-72 rounded bg-panel" />
      <div className="grid grid-cols-5 gap-3">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-32 rounded-lg border border-line bg-panel" />)}</div>
      <div className="h-96 rounded-lg border border-line bg-panel" />
    </div>
  );
}
