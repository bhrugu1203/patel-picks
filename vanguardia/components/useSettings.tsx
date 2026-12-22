"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_SETTINGS } from "@/lib/defaults";
import type { SettingsKey, SettingsMap } from "@/lib/types";

const SETTINGS_CHANGED = "settings:changed";
type SettingsEvent = CustomEvent<{ key: SettingsKey; value: unknown; source: symbol }>;

/** Load a settings document from SQLite and persist edits (debounced) so calculators survive refreshes. */
export function usePersistedSettings<K extends SettingsKey>(key: K) {
  const [value, setValue] = useState<SettingsMap[K]>(DEFAULT_SETTINGS[key]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const self = useRef(Symbol(key));

  // several components can edit the same document (the analyst intake and the Advisor page), so keep them in step
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as SettingsEvent).detail;
      if (d.key === key && d.source !== self.current) setValue(d.value as SettingsMap[K]);
    };
    window.addEventListener(SETTINGS_CHANGED, h);
    return () => window.removeEventListener(SETTINGS_CHANGED, h);
  }, [key]);

  useEffect(() => {
    let alive = true;
    fetch(`/api/settings/${key}`)
      .then((r) => r.json())
      .then((v: SettingsMap[K]) => {
        if (alive) {
          setValue(v);
          setLoaded(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [key]);

  const update = useCallback(
    (next: SettingsMap[K] | ((prev: SettingsMap[K]) => SettingsMap[K])) => {
      setValue((prev) => {
        const v = typeof next === "function" ? (next as (p: SettingsMap[K]) => SettingsMap[K])(prev) : next;
        if (timer.current) clearTimeout(timer.current);
        setSaving("saving");
        timer.current = setTimeout(() => {
          fetch(`/api/settings/${key}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(v) }).then(() => setSaving("saved"));
        }, 400);
        queueMicrotask(() => window.dispatchEvent(new CustomEvent(SETTINGS_CHANGED, { detail: { key, value: v, source: self.current } })));
        return v;
      });
    },
    [key],
  );

  const reset = useCallback(() => update(DEFAULT_SETTINGS[key]), [key, update]);

  return { value, update, reset, loaded, saving };
}

export function SaveState({ state }: { state: "idle" | "saving" | "saved" }) {
  if (state === "idle") return null;
  return <span className="text-[11px] text-dim">{state === "saving" ? "Saving…" : "Saved to SQLite"}</span>;
}
