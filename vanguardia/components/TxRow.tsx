"use client";

import { Check, Trash2 } from "lucide-react";
import { relDay } from "@/lib/analytics";
import { CategoryIcon, CategorySelect } from "@/components/category";
import { fmtUsd2 } from "@/lib/format";
import { merchantName } from "@/lib/merchant";
import type { Transaction } from "@/lib/types";

export function Amount({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`num whitespace-nowrap ${value > 0 ? "text-pos" : "text-fg"} ${className}`}>
      {value > 0 ? "+" : "−"}
      {fmtUsd2(Math.abs(value))}
    </span>
  );
}

/** One ledger row: icon, merchant, category picker, account, amount, review + delete actions. */
export function TxRow({
  t,
  onCategory,
  onReview,
  onDelete,
  showDate = false,
  compact = false,
}: {
  t: Transaction;
  onCategory?: (t: Transaction, category: string) => void;
  onReview?: (t: Transaction, reviewed: boolean) => void;
  onDelete?: (t: Transaction) => void;
  showDate?: boolean;
  compact?: boolean;
}) {
  const name = merchantName(t.description);
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const when = t.date === todayIso ? "Today" : relDay(t.date, todayIso).startsWith("In ") ? t.date : relDay(t.date, todayIso);
  const reviewBtn = onReview && (
    <button
      onClick={() => onReview(t, !t.reviewed)}
      aria-label={t.reviewed ? `Mark ${name} unreviewed` : `Mark ${name} reviewed`}
      title={t.reviewed ? "Reviewed" : "Mark reviewed"}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line-strong bg-white/[0.03] text-muted transition-all hover:scale-110 hover:border-pos/40 hover:bg-pos-bg hover:text-pos active:scale-95"
    >
      <Check size={14} strokeWidth={2.25} />
    </button>
  );

  // narrow columns (the Home review queue): name and amount on top, details and action below
  if (compact) {
    return (
      <div className="group flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.025]">
        <div className="relative shrink-0">
          <CategoryIcon category={t.category} size={34} />
          {!t.reviewed && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-panel" title="Needs review" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-medium text-fg" title={t.description}>
            {name}
          </div>
          <div className="mt-1.5 flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[12px] text-dim">
            <span className="shrink-0">
              {onCategory ? <CategorySelect value={t.category} onChange={(c) => onCategory(t, c)} label={`Category for ${name}`} /> : t.category}
            </span>
            <span className="min-w-0 truncate">{t.account}</span>
            {showDate && (
              <>
                <span aria-hidden className="shrink-0 text-line-strong">·</span>
                <span className="num shrink-0">{when}</span>
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <Amount value={t.amount} className="text-[13.5px] font-medium" />
          {!t.reviewed && reviewBtn}
        </div>
      </div>
    );
  }

  return (
    <div className={`group flex items-center gap-3 px-4 sm:gap-3.5 sm:px-6 ${compact ? "py-3" : "py-3.5"} transition-colors hover:bg-white/[0.025]`}>
      <div className="relative shrink-0">
        <CategoryIcon category={t.category} size={compact ? 34 : 36} />
        {!t.reviewed && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-panel" title="Needs review" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-medium text-fg" title={t.description}>
          {name}
        </div>
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-dim">
          {onCategory ? <CategorySelect value={t.category} onChange={(c) => onCategory(t, c)} label={`Category for ${name}`} /> : <span>{t.category}</span>}
          <span className="truncate">{t.account}</span>
          {showDate && (
            <>
              <span aria-hidden className="text-line-strong">·</span>
              <span className="num whitespace-nowrap">{when}</span>
            </>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3.5">
      <Amount value={t.amount} className="text-right text-[14px] font-medium" />
      {(onReview || onDelete) && (
        <div className="flex items-center gap-1">
          {onReview && (
            <button
              onClick={() => onReview(t, !t.reviewed)}
              aria-label={t.reviewed ? `Mark ${name} unreviewed` : `Mark ${name} reviewed`}
              title={t.reviewed ? "Reviewed" : "Mark reviewed"}
              className={`grid h-8 w-8 place-items-center rounded-lg border transition-colors ${
                t.reviewed
                  ? "border-transparent text-dim opacity-0 hover:bg-white/[0.05] hover:text-fg group-hover:opacity-100 focus:opacity-100"
                  : "border-line-strong bg-white/[0.03] text-muted hover:border-pos/40 hover:bg-pos-bg hover:text-pos"
              }`}
            >
              <Check size={15} strokeWidth={2.25} />
            </button>
          )}
          {onDelete && (
            <button
              onClick={() => onDelete(t)}
              aria-label={`Delete ${name}`}
              className="grid h-8 w-8 place-items-center rounded-lg text-dim opacity-60 hover:bg-neg-bg hover:opacity-100 sm:opacity-0 hover:text-neg group-hover:opacity-100 focus:opacity-100"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
