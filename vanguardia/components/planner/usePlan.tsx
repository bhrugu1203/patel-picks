"use client";

import { useCallback, useEffect, useState } from "react";
import { usePersistedSettings } from "@/components/useSettings";
import { LEDGER_CHANGED } from "@/components/useLedger";
import type { Baseline } from "@/lib/planner/baseline";
import type { Goal } from "@/lib/types";

type PlanPayload = { baseline: Baseline; goals: Goal[] };

/**
 * The household baseline (from the ledger, computed server-side) plus the live advisor profile.
 * Every planning engine is pure, so pages run them client-side against these two inputs.
 */
export function usePlan() {
  const [data, setData] = useState<PlanPayload | null>(null);
  const advisor = usePersistedSettings("advisor");

  const reload = useCallback(async () => {
    const r = await fetch("/api/plan");
    if (r.ok) setData((await r.json()) as PlanPayload);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    reload();
    const h = () => void reload();
    window.addEventListener(LEDGER_CHANGED, h);
    return () => window.removeEventListener(LEDGER_CHANGED, h);
  }, [reload]);

  return {
    baseline: data?.baseline ?? null,
    goals: data?.goals ?? [],
    advisor: advisor.value,
    updateAdvisor: advisor.update,
    advisorLoaded: advisor.loaded,
    saving: advisor.saving,
    ready: !!data && advisor.loaded,
  };
}
