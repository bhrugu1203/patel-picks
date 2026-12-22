"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Legend, Panel, Segmented, TooltipBox } from "@/components/ui";
import { fmtCompact, fmtDate, fmtSignedPct, fmtUsd } from "@/lib/format";
import type { Snapshot } from "@/lib/types";

type Range = "1M" | "3M" | "6M" | "1Y" | "ALL";
const WEEKS: Record<Range, number> = { "1M": 4, "3M": 13, "6M": 26, "1Y": 52, ALL: Infinity };

const C = { cash: "var(--color-s1)", equities: "var(--color-s2)", realEstate: "var(--color-s3)", liabilities: "var(--color-s8)", nw: "var(--color-s1)" };

export function NetWorthChart({ snapshots, className }: { snapshots: Snapshot[]; className?: string }) {
  const [range, setRange] = useState<Range>("1Y");
  const [view, setView] = useState<"nw" | "mix">("nw");

  const data = useMemo(() => {
    const n = WEEKS[range];
    const slice = Number.isFinite(n) ? snapshots.slice(-(n + 1)) : snapshots;
    return slice.map((s) => ({ ...s, netWorth: s.cash + s.equities + s.realEstate - s.liabilities, negLiabilities: -s.liabilities }));
  }, [snapshots, range]);

  const first = data[0];
  const last = data[data.length - 1];
  const change = first && last ? last.netWorth - first.netWorth : 0;
  const changePct = first ? change / Math.abs(first.netWorth) : 0;

  return (
    <Panel
      className={className}
      title="Net Worth & Asset Allocation"
      subtitle={
        <span className="num">
          {fmtUsd(last?.netWorth ?? 0)} · <span className={change >= 0 ? "text-pos" : "text-neg"}>{change >= 0 ? "+" : "−"}{fmtUsd(Math.abs(change))} ({fmtSignedPct(changePct)})</span> over {range === "ALL" ? "all history" : range}
        </span>
      }
      right={
        <div className="flex flex-wrap gap-2">
          <Segmented value={view} onChange={setView} options={[{ value: "nw", label: "Net worth" }, { value: "mix", label: "Composition" }]} />
          <Segmented value={range} onChange={setRange} options={(Object.keys(WEEKS) as Range[]).map((r) => ({ value: r, label: r }))} />
        </div>
      }
    >
      <div className="mb-3">
        {view === "nw" ? (
          <Legend items={[{ label: "Net worth", color: C.nw }]} />
        ) : (
          <Legend items={[{ label: "Cash", color: C.cash }, { label: "Equities", color: C.equities }, { label: "Real estate", color: C.realEstate }, { label: "Liabilities", color: C.liabilities }]} />
        )}
      </div>
      <div className="h-[320px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} stackOffset={view === "mix" ? "sign" : undefined}>
            <defs>
              <linearGradient id="nwFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#338ced" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#338ced" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={(d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", ...(range === "ALL" || range === "1Y" ? { year: "2-digit" } : { day: "numeric" }), timeZone: "UTC" })}
              tick={{ fill: "var(--color-dim)", fontSize: 11 }}
              axisLine={{ stroke: "var(--color-line)" }}
              tickLine={false}
              minTickGap={40}
            />
            <YAxis
              tickFormatter={(v: number) => fmtCompact(v)}
              tick={{ fill: "var(--color-dim)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={64}
              domain={view === "nw" ? ["dataMin - 10000", "dataMax + 10000"] : ["auto", "auto"]}
            />
            <Tooltip
              cursor={{ stroke: "var(--color-line-strong)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                return (
                  <TooltipBox
                    title={fmtDate(p.date)}
                    rows={[
                      { label: "Net worth", value: fmtUsd(p.netWorth), color: view === "nw" ? C.nw : undefined },
                      { label: "Cash", value: fmtUsd(p.cash), color: view === "mix" ? C.cash : undefined },
                      { label: "Equities", value: fmtUsd(p.equities), color: view === "mix" ? C.equities : undefined },
                      { label: "Real estate", value: fmtUsd(p.realEstate), color: view === "mix" ? C.realEstate : undefined },
                      { label: "Liabilities", value: `−${fmtUsd(p.liabilities)}`, color: view === "mix" ? C.liabilities : undefined },
                    ]}
                  />
                );
              }}
            />
            {view === "nw" ? (
              <Area type="monotone" dataKey="netWorth" stroke={C.nw} strokeWidth={2} fill="url(#nwFill)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--color-panel)" }} />
            ) : (
              <>
                <ReferenceLine y={0} stroke="var(--color-line-strong)" />
                <Area type="monotone" dataKey="cash" stackId="a" stroke={C.cash} strokeWidth={1.5} fill={C.cash} fillOpacity={0.35} />
                <Area type="monotone" dataKey="equities" stackId="a" stroke={C.equities} strokeWidth={1.5} fill={C.equities} fillOpacity={0.3} />
                <Area type="monotone" dataKey="realEstate" stackId="a" stroke={C.realEstate} strokeWidth={1.5} fill={C.realEstate} fillOpacity={0.25} />
                <Area type="monotone" dataKey="negLiabilities" stackId="a" stroke={C.liabilities} strokeWidth={1.5} fill={C.liabilities} fillOpacity={0.25} />
              </>
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}
