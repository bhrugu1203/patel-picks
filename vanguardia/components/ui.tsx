"use client";

import { ArrowDownRight, ArrowUpRight, Minus, X } from "lucide-react";
import { useEffect, type ReactNode } from "react";

export function Panel({ title, subtitle, right, children, className = "", bodyClass = "p-6" }: {
  title?: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={`card rounded-2xl ${className}`}>
      {(title || right) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-fg">{title}</h2>
            {subtitle && <p className="mt-1 text-[12px] text-muted">{subtitle}</p>}
          </div>
          {right && <div className="max-w-full shrink-0">{right}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function PageHeader({ eyebrow, title, description, right }: { eyebrow: string; title: string; description?: string; right?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="mt-1.5 text-[26px] font-semibold tracking-[-0.02em]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-muted">{description}</p>}
      </div>
      {right}
    </div>
  );
}

/** Delta badge. `kind` controls whether a positive delta is good (emerald) or bad (crimson). */
export function DeltaBadge({ value, label, format, invert = false }: {
  value: number | null;
  label?: string;
  format: (n: number) => string;
  invert?: boolean;
}) {
  if (value === null || !Number.isFinite(value)) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-[11px] text-dim">
        <Minus size={10} /> {label} n/a
      </span>
    );
  }
  const flat = Math.abs(value) < 1e-6;
  const good = invert ? value < 0 : value > 0;
  const cls = flat ? "text-muted bg-white/[0.04] border-line" : good ? "text-pos bg-pos-bg border-transparent" : "text-neg bg-neg-bg border-transparent";
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`num inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${cls}`}>
      <Icon size={11} strokeWidth={2.25} />
      {format(value)}
      {label && <span className="ml-1 font-normal opacity-70">{label}</span>}
    </span>
  );
}

export function KpiCard({ label, value, sub, badges, icon }: { label: string; value: string; sub?: ReactNode; badges?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="card card-hover rounded-2xl p-5">
      <div className="flex items-center justify-between text-[12px] font-medium text-muted">
        {label}
        <span className="text-dim">{icon}</span>
      </div>
      <div className="num mt-3 text-[28px] font-semibold leading-none tracking-[-0.02em]">{value}</div>
      {sub && <div className="mt-2 text-[12px] text-dim">{sub}</div>}
      {badges && <div className="mt-4 flex flex-wrap gap-1.5">{badges}</div>}
    </div>
  );
}

export function Metric({ label, value, tone = "fg", hint }: { label: string; value: string; tone?: "fg" | "pos" | "neg" | "warn"; hint?: string }) {
  const color = { fg: "text-fg", pos: "text-pos", neg: "text-neg", warn: "text-warn" }[tone];
  return (
    <div className="inset px-4 py-3.5">
      <div className="text-[11.5px] font-medium text-muted">{label}</div>
      <div className={`num mt-1.5 text-[20px] font-semibold ${color}`}>{value}</div>
      {hint && <div className="mt-1 text-[11px] text-dim">{hint}</div>}
    </div>
  );
}

export function SliderField({ label, value, min, max, step, onChange, format }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
  format: (n: number) => string;
}) {
  const fill = `${((Math.min(Math.max(value, min), max) - min) / (max - min)) * 100}%`;
  return (
    <label className="block">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[12px] text-muted">{label}</span>
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
          className="field field-sm num w-28 text-right"
          aria-label={label}
        />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--fill" as string]: fill }}
        className="w-full"
        aria-label={`${label} slider`}
      />
      <div className="num mt-1 flex justify-between text-[11px] text-dim">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </label>
  );
}

export function NumField({ label, value, onChange, step = 1, prefix, suffix }: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  step?: number;
  prefix?: string;
  suffix?: string;
}) {
  return (
    <label className="block">
      <span className="text-[11.5px] text-muted">{label}</span>
      <div className="field-group mt-1.5">
        {prefix && <span className="pl-3 text-[12.5px] text-dim">{prefix}</span>}
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
          className="num h-9 px-3 text-[13px] text-fg"
        />
        {suffix && <span className="pr-2.5 text-[12px] text-dim">{suffix}</span>}
      </div>
    </label>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-white/[0.03] p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`num rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${value === o.value ? "bg-gradient-to-b from-white/[0.14] to-white/[0.06] text-fg shadow-sm" : "text-muted hover:text-fg"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Button({ children, onClick, variant = "default", type = "button", disabled }: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "default" | "primary" | "ghost";
  type?: "button" | "submit";
  disabled?: boolean;
}) {
  const cls = {
    default: "border border-line-strong bg-white/[0.03] text-fg hover:bg-white/[0.06]",
    primary: "btn-gradient text-white",
    ghost: "text-muted hover:bg-white/[0.05] hover:text-fg",
  }[variant];
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={`inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-[13px] font-medium transition-[background,filter,color,box-shadow,transform] active:scale-[0.97] disabled:opacity-40 ${cls}`}>
      {children}
    </button>
  );
}

export function Modal({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`max-h-[calc(100vh-2rem)] w-full overflow-y-auto rounded-2xl border border-line-strong bg-panel shadow-2xl ${wide ? "max-w-xl" : "max-w-md"}`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h3 className="text-[14px] font-semibold">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="text-muted hover:text-fg">
            <X size={16} />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

/** Recharts tooltip container styled for the terminal. */
export function TooltipBox({ title, rows }: { title: ReactNode; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-44 rounded-lg border border-line-strong bg-[#0b1220]/95 px-3 py-2.5 shadow-2xl backdrop-blur">
      <div className="mb-1.5 text-[11px] text-muted">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 py-0.5 text-[12px]">
          <span className="flex items-center gap-1.5 text-muted">
            {r.color && <span className="h-2 w-2 rounded-sm" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="num text-fg">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5 text-[11px] text-muted">
          <span className="h-0.5 w-3.5 rounded" style={{ background: i.dashed ? `repeating-linear-gradient(90deg, ${i.color} 0 3px, transparent 3px 5px)` : i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Horizontal progress bar with an optional pace marker (fraction of period elapsed). */
export function ProgressBar({ value, color, pace, height = 6, label, gradient, shine = false }: { value: number; color?: string; pace?: number; height?: number; label?: string; gradient?: string; shine?: boolean }) {
  const over = value > 1;
  const base = over ? "var(--color-neg)" : (color ?? "var(--color-accent)");
  // soft left-to-right ramp so the bar reads as a fill, not a flat block
  const fill = over ? `linear-gradient(90deg, color-mix(in srgb, ${base} 70%, transparent), ${base})` : (gradient ?? `linear-gradient(90deg, color-mix(in srgb, ${base} 70%, transparent), ${base})`);
  return (
    <div
      className="relative w-full rounded-full bg-white/[0.06]"
      style={{ height }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(value, 9.99) * 100)}
    >
      <div className="absolute inset-y-0 left-0 overflow-hidden rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.min(value, 1) * 100}%`, background: fill }}>
        {shine && <span className="shimmer" />}
      </div>
      {pace !== undefined && pace > 0 && pace < 1 && (
        <div className="absolute -top-[3px] w-[2px] rounded-full bg-fg/80 shadow-[0_0_0_2px_var(--color-panel)]" style={{ left: `calc(${pace * 100}% - 1px)`, height: height + 6 }} title="Where you'd be at an even pace" />
      )}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="text-[13px] text-fg">{title}</div>
      {body && <p className="max-w-sm text-[12px] text-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`card animate-pulse rounded-2xl ${className}`} />;
}
