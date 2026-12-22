// Chart colors in one place. Recharts takes raw values, so these mirror the CSS tokens in app/globals.css.
export const CHART = {
  accent: "#338ced",
  violet: "#8b5cf6",
  cyan: "#22d3ee",
  income: "#338ced",
  spend: "#e76624",
  muted: "#94a3b8",
  dim: "#64748b",
  grid: "rgba(255,255,255,0.05)",
  /** gradient used for the "active" series stroke and hero bars */
  strokeGradient: "linear-gradient(90deg, #22d3ee, #8b5cf6)",
} as const;

/** Shared axis tick style: muted, 11px, tabular figures come from the stylesheet. */
export const AXIS_TICK = { fill: "var(--color-dim)", fontSize: 11 } as const;
