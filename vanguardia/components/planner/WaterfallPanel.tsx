"use client";

import { ArrowDown, Check } from "lucide-react";
import { NumField, Panel } from "@/components/ui";
import { fmtUsd } from "@/lib/format";
import type { WaterfallResult } from "@/lib/planner/waterfall";
import { SeeTheMath } from "./SeeTheMath";

const STATUS = {
  done: { label: "Done", cls: "text-pos border-pos/25 bg-pos-bg" },
  active: { label: "Funding now", cls: "text-accent border-accent/30 bg-accent/10" },
  queued: { label: "Up next", cls: "text-dim border-line bg-white/[0.02]" },
} as const;

/** Next Best Dollar: the fixed priority order, with what each step gets from the monthly surplus and a lump sum. */
export function WaterfallPanel({ w, lump, onLump }: { w: WaterfallResult; lump: number; onLump: (n: number) => void }) {
  return (
    <Panel
      title="Next best dollar"
      subtitle={
        <span className="num">
          {fmtUsd(w.surplus)}/mo surplus{w.lump > 0 ? ` + ${fmtUsd(w.lump)} lump sum` : ""}, routed in a fixed, conflict-free order
        </span>
      }
      right={
        <div className="w-40">
          <NumField label="Got a lump sum?" prefix="$" step={500} value={lump} onChange={(n) => onLump(Math.max(0, n))} />
        </div>
      }
      bodyClass="p-0"
    >
      {w.next && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-gradient-to-r from-accent/[0.10] to-transparent px-6 py-3.5 text-[13px]">
          <ArrowDown size={14} className="text-accent" />
          <span className="text-muted">Your next dollar goes to</span>
          <span className="font-semibold">{w.next.title}</span>
        </div>
      )}
      <ol className="divide-y divide-line">
        {w.steps.map((s) => {
          const st = STATUS[s.status];
          return (
            <li key={s.id} className={`flex gap-4 px-6 py-4 ${s.status === "queued" ? "opacity-70" : ""}`}>
              <span
                className={`num grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[12px] font-semibold ${s.status === "done" ? "border-pos/40 bg-pos-bg text-pos" : s.status === "active" ? "border-accent/50 bg-accent/15 text-fg" : "border-line text-dim"}`}
              >
                {s.status === "done" ? <Check size={13} strokeWidth={2.5} /> : s.rank}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-[13.5px] font-medium">{s.title}</span>
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10.5px] font-medium ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="num flex shrink-0 gap-3 text-[12.5px]">
                    {s.monthly > 0 && <span className="text-fg">{fmtUsd(s.monthly)}/mo</span>}
                    {s.lump > 0 && <span className="text-cyan">{fmtUsd(s.lump)} now</span>}
                    {s.status !== "done" && Number.isFinite(s.remaining) && s.remaining > 0 && <span className="text-dim">{fmtUsd(s.remaining)} to go</span>}
                  </div>
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">{s.why}</p>
                <div className="mt-2">
                  <SeeTheMath trace={s.math} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="border-t border-line px-6 py-3 text-[11px] leading-relaxed text-dim">
        No products, providers or affiliates are recommended. “High-yield savings” and “low-cost index fund” are categories; compare fees yourself.
      </p>
    </Panel>
  );
}
