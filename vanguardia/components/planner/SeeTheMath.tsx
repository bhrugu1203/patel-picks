"use client";

import { useId, useState } from "react";
import { Calculator, ChevronDown } from "lucide-react";
import type { MathTrace } from "@/lib/planner/math";

/** Collapsible, auditable breakdown of one deterministic calculation: inputs, formula, worked steps, result, impact. */
export function SeeTheMath({ trace, label = "See the math", defaultOpen = false }: { trace: MathTrace; label?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        className="inline-flex items-center gap-1.5 rounded-md text-[11.5px] font-medium text-accent transition-colors hover:text-[#7cb5f5]"
      >
        <Calculator size={12} />
        {label}
        <ChevronDown size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id={id} className="mt-2.5 space-y-3 rounded-xl border border-line bg-black/20 p-3.5 text-[12px]">
          <div>
            <div className="eyebrow mb-1">Formula</div>
            <p className="leading-relaxed text-muted">{trace.formula}</p>
          </div>
          {trace.inputs.length > 0 && (
            <div>
              <div className="eyebrow mb-1">Inputs</div>
              <dl className="divide-y divide-line">
                {trace.inputs.map((i) => (
                  <div key={i.label} className="flex items-baseline justify-between gap-4 py-1">
                    <dt className="min-w-0 text-muted">{i.label}</dt>
                    <dd className="num shrink-0 text-right text-fg">{i.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {trace.steps.length > 0 && (
            <div>
              <div className="eyebrow mb-1">Worked steps</div>
              <ol className="num space-y-1 text-[11.5px] leading-relaxed text-muted">
                {trace.steps.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-dim">{i + 1}.</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div className="flex flex-col gap-1 border-t border-line pt-2.5">
            <div className="text-[12.5px] font-medium text-fg">{trace.result}</div>
            {trace.impact && <div className="text-[11.5px] text-pos">{trace.impact}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export const SEVERITY_STYLE = {
  positive: { cls: "text-pos border-pos/25 bg-pos-bg", label: "Healthy" },
  watch: { cls: "text-warn border-warn/25 bg-warn-bg", label: "Watch" },
  critical: { cls: "text-neg border-neg/25 bg-neg-bg", label: "Act now" },
} as const;
