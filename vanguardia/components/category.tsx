"use client";

import {
  Briefcase, Car, CircleDashed, CreditCard, HeartPulse, Home, KeyRound, Plane, Repeat, Shield,
  ShoppingBag, ShoppingBasket, TrendingUp, UtensilsCrossed, Wrench, Zap, type LucideIcon,
} from "lucide-react";
import { CATEGORIES } from "@/lib/defaults";

// Identity colors follow the category everywhere (chips, bars, lists); never re-assigned by rank.
export const CATEGORY_META: Record<string, { icon: LucideIcon; color: string }> = {
  Income: { icon: Briefcase, color: "#34d399" },
  "Rental Income": { icon: KeyRound, color: "#2dd4bf" },
  "Investment Income": { icon: TrendingUp, color: "#4ade80" },
  Housing: { icon: Home, color: "#338ced" },
  "Debt Payment": { icon: CreditCard, color: "#7c8db5" },
  Utilities: { icon: Zap, color: "#0aac23" },
  Groceries: { icon: ShoppingBasket, color: "#00a888" },
  Dining: { icon: UtensilsCrossed, color: "#e76624" },
  Transportation: { icon: Car, color: "#d28e05" },
  Shopping: { icon: ShoppingBag, color: "#e24d8b" },
  Subscriptions: { icon: Repeat, color: "#9887ef" },
  Insurance: { icon: Shield, color: "#5b9bd5" },
  Travel: { icon: Plane, color: "#22b8cf" },
  Health: { icon: HeartPulse, color: "#eb6263" },
  "Property Expense": { icon: Wrench, color: "#b0794a" },
  Other: { icon: CircleDashed, color: "#8f98a8" },
};

export const metaOf = (c: string) => CATEGORY_META[c] ?? CATEGORY_META.Other;

export function CategoryIcon({ category, size = 32 }: { category: string; size?: number }) {
  const { icon: Icon, color } = metaOf(category);
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full"
      style={{ width: size, height: size, background: `${color}1f`, color, boxShadow: `inset 0 0 0 1px ${color}33` }}
      aria-hidden
    >
      <Icon size={Math.round(size * 0.47)} strokeWidth={2} />
    </span>
  );
}

export function CategoryChip({ category }: { category: string }) {
  const { color } = metaOf(category);
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-white/[0.05] px-2 text-[11.5px] font-medium text-muted">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {category}
    </span>
  );
}

/** Inline category picker styled as a chip. */
export function CategorySelect({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  const { color } = metaOf(value);
  return (
    <span className="relative inline-flex items-center">
      <span className="pointer-events-none absolute left-2 h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="h-6 cursor-pointer appearance-none [field-sizing:content] rounded-md border border-transparent bg-white/[0.05] pl-5 pr-2 text-[11.5px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg focus:border-accent focus:outline-none"
      >
        {CATEGORIES.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </span>
  );
}
