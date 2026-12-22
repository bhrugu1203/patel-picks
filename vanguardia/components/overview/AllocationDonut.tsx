"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Panel, TooltipBox } from "@/components/ui";
import { fmtPct, fmtUsd } from "@/lib/format";
import type { Snapshot } from "@/lib/types";

export function AllocationDonut({ snapshot }: { snapshot?: Snapshot }) {
  if (!snapshot) return null;
  const assets = snapshot.cash + snapshot.equities + snapshot.realEstate;
  const rows = [
    { name: "Cash", value: snapshot.cash, color: "var(--color-s1)", share: snapshot.cash / assets, shareLabel: "of assets" },
    { name: "Equities", value: snapshot.equities, color: "var(--color-s2)", share: snapshot.equities / assets, shareLabel: "of assets" },
    { name: "Real Estate / REITs", value: snapshot.realEstate, color: "var(--color-s3)", share: snapshot.realEstate / assets, shareLabel: "of assets" },
    { name: "Liabilities", value: snapshot.liabilities, color: "var(--color-s8)", share: snapshot.liabilities / assets, shareLabel: "debt ÷ assets" },
  ];
  const nw = assets - snapshot.liabilities;

  return (
    <Panel title="Balance Sheet Mix" subtitle="Gross assets vs liabilities">
      <div className="relative h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={rows} dataKey="value" nameKey="name" innerRadius="66%" outerRadius="92%" paddingAngle={1.5} stroke="var(--color-panel)" strokeWidth={2} startAngle={90} endAngle={-270}>
              {rows.map((r) => (
                <Cell key={r.name} fill={r.color} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof rows)[number];
                return <TooltipBox title={r.name} rows={[{ label: "Balance", value: fmtUsd(r.value), color: r.color }, { label: r.shareLabel, value: fmtPct(r.share) }]} />;
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center">
            <div className="eyebrow">Net worth</div>
            <div className="num text-[19px] font-medium">{fmtUsd(nw)}</div>
          </div>
        </div>
      </div>
      <table className="mt-4 w-full text-[12px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t border-line">
              <td className="py-2">
                <span className="flex items-center gap-2 text-muted">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: r.color }} />
                  {r.name}
                </span>
              </td>
              <td className="num py-2 text-right">{r.name === "Liabilities" ? "−" : ""}{fmtUsd(r.value)}</td>
              <td className="num w-24 py-2 text-right text-muted">
                {fmtPct(r.share)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
