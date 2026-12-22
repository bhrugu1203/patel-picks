"use client";

import { useCallback, useEffect, useState } from "react";
import type { Transaction } from "@/lib/types";

export const LEDGER_CHANGED = "ledger:changed";
export const announceLedgerChange = () => window.dispatchEvent(new Event(LEDGER_CHANGED));

/** Ledger rows from SQLite plus mutation helpers that refresh after each write. */
export function useLedger() {
  const [tx, setTx] = useState<Transaction[] | null>(null);

  const reload = useCallback(async () => {
    const r = await fetch("/api/transactions");
    const j = (await r.json()) as { transactions: Transaction[] };
    setTx(j.transactions);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    reload();
    // the header's Add transaction lives outside the page, so it announces writes
    const onChange = () => void reload();
    window.addEventListener(LEDGER_CHANGED, onChange);
    return () => window.removeEventListener(LEDGER_CHANGED, onChange);
  }, [reload]);

  const patch = useCallback(
    async (body: { ids?: number[]; category?: string; reviewed?: boolean; applyToMerchant?: string }) => {
      // optimistic update so review/recategorize feel instant
      setTx((prev) =>
        prev?.map((t) =>
          body.ids?.includes(t.id) ? { ...t, ...(body.category ? { category: body.category } : {}), ...(body.reviewed !== undefined ? { reviewed: body.reviewed } : {}) } : t,
        ) ?? prev,
      );
      const res = await fetch("/api/transactions", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const out = (await res.json()) as { updated?: number; merchant?: string };
      if (body.applyToMerchant) await reload();
      announceLedgerChange();
      return out;
    },
    [reload],
  );

  const remove = useCallback(
    async (id: number) => {
      setTx((prev) => prev?.filter((t) => t.id !== id) ?? prev);
      await fetch(`/api/transactions?id=${id}`, { method: "DELETE" });
      announceLedgerChange();
    },
    [],
  );

  return { tx, reload, patch, remove };
}
