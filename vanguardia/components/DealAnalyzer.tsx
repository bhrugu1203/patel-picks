"use client";

import { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Legend, Metric, NumField, PageHeader, Panel, TooltipBox } from "@/components/ui";
import { SaveState, usePersistedSettings } from "@/components/useSettings";
import { analyzeDeal } from "@/lib/finance";
import { ScenarioSimulator } from "@/components/planner/ScenarioSimulator";
import type { LifeEvent } from "@/lib/planner/scenario";
import { fmtCompact, fmtPct, fmtUsd, fmtX } from "@/lib/format";
import type { DealSettings } from "@/lib/types";

const C = { loan: "var(--color-s8)", equity: "var(--color-s3)" };

export function DealAnalyzer() {
  const { value: d, update, reset, saving } = usePersistedSettings("deal");
  const r = useMemo(() => analyzeDeal(d), [d]);
  const set = <K extends keyof DealSettings>(k: K) => (v: number) => update({ ...d, [k]: v });

  const dscrTone = r.dscr >= 1.25 ? "pos" : r.dscr >= 1 ? "warn" : "neg";
  const cfTone = r.monthlyCashFlow >= 0 ? "pos" : "neg";
  const dealEvent = useMemo<LifeEvent[]>(
    () => [{ id: "deal", type: "property", label: "This rental deal", price: d.price, cashIn: r.cashInvested, loan: r.loanAmount, rate: d.rate, termYears: d.termYears, monthlyCashFlow: r.monthlyCashFlow, appreciation: d.appreciationPct }],
    [d, r],
  );
  const chart = r.schedule.map((y) => ({ ...y, label: `Y${y.year}`, loan: y.endBalance }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Real Estate"
        title="Deal Analyzer"
        description="Rental underwriting. NOI is before CapEx reserves and debt service (institutional convention); cash flow is after both."
        right={
          <div className="flex items-center gap-3">
            <SaveState state={saving} />
            <Button variant="ghost" onClick={reset}><RotateCcw size={13} /> Reset</Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Metric label="Net Operating Income" value={fmtUsd(r.noi)} hint={`${fmtUsd(r.noi / 12)} / mo`} />
        <Metric label="Cap Rate" value={fmtPct(r.capRate, 2)} hint="NOI ÷ purchase price" tone={r.capRate >= 0.06 ? "pos" : r.capRate >= 0.045 ? "fg" : "warn"} />
        <Metric label="Cash-on-Cash" value={fmtPct(r.cashOnCash, 2)} hint={`on ${fmtUsd(r.cashInvested)} invested`} tone={r.cashOnCash >= 0.08 ? "pos" : r.cashOnCash >= 0 ? "fg" : "neg"} />
        <Metric label="DSCR" value={fmtX(r.dscr)} hint="Lenders want ≥ 1.25x" tone={dscrTone} />
        <Metric label="Monthly Cash Flow" value={fmtUsd(r.monthlyCashFlow)} hint={`${fmtUsd(r.annualCashFlow)} / yr`} tone={cfTone} />
        <Metric label="Break-even Occupancy" value={fmtPct(r.breakEvenOccupancy)} hint={`GRM ${r.grm.toFixed(1)}x`} tone={r.breakEvenOccupancy <= 0.85 ? "pos" : r.breakEvenOccupancy <= 1 ? "warn" : "neg"} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Panel title="Underwriting inputs" bodyClass="p-5 space-y-6">
          <Group title="Acquisition & financing">
            <NumField label="Purchase price" prefix="$" step={5000} value={d.price} onChange={set("price")} />
            <NumField label="Down payment" suffix="%" step={1} value={d.downPct} onChange={set("downPct")} />
            <NumField label="Interest rate" suffix="%" step={0.125} value={d.rate} onChange={set("rate")} />
            <NumField label="Loan term" suffix="yrs" step={5} value={d.termYears} onChange={set("termYears")} />
            <NumField label="Closing costs" suffix="%" step={0.5} value={d.closingPct} onChange={set("closingPct")} />
            <NumField label="Appreciation" suffix="%/yr" step={0.5} value={d.appreciationPct} onChange={set("appreciationPct")} />
          </Group>
          <Group title="Income">
            <NumField label="Gross monthly rent" prefix="$" step={50} value={d.rent} onChange={set("rent")} />
            <NumField label="Vacancy rate" suffix="%" step={1} value={d.vacancyPct} onChange={set("vacancyPct")} />
          </Group>
          <Group title="Operating expenses">
            <NumField label="Property taxes" prefix="$" suffix="/yr" step={100} value={d.taxesAnnual} onChange={set("taxesAnnual")} />
            <NumField label="Insurance" prefix="$" suffix="/yr" step={50} value={d.insuranceAnnual} onChange={set("insuranceAnnual")} />
            <NumField label="Maintenance" suffix="% rent" step={1} value={d.maintenancePct} onChange={set("maintenancePct")} />
            <NumField label="CapEx reserve" suffix="% rent" step={1} value={d.capexPct} onChange={set("capexPct")} />
            <NumField label="Management" suffix="% EGI" step={1} value={d.managementPct} onChange={set("managementPct")} />
          </Group>
        </Panel>

        <div className="space-y-6 xl:col-span-2">
          <Panel title="Annual pro forma" subtitle="Year 1">
            <div className="grid grid-cols-1 gap-x-10 md:grid-cols-2">
              <table className="w-full text-[12.5px]">
                <tbody>
                  <Row label="Gross scheduled income" value={r.grossScheduledIncome} />
                  <Row label={`Vacancy loss (${d.vacancyPct}%)`} value={-r.vacancyLoss} />
                  <Row label="Effective gross income" value={r.effectiveGrossIncome} strong />
                  {r.expenseBreakdown.map((e) => (
                    <Row key={e.label} label={e.label} value={-e.annual} />
                  ))}
                  <Row label="Net operating income" value={r.noi} strong />
                </tbody>
              </table>
              <table className="w-full text-[12.5px]">
                <tbody>
                  <Row label="Net operating income" value={r.noi} />
                  <Row label={`CapEx reserve (${d.capexPct}%)`} value={-r.capexReserve} />
                  <Row label={`Debt service (${fmtUsd(r.monthlyDebtService)}/mo)`} value={-r.annualDebtService} />
                  <Row label="Cash flow after debt service" value={r.annualCashFlow} strong tone />
                  <Row label="Loan amount" value={r.loanAmount} muted />
                  <Row label="Down payment" value={r.downPayment} muted />
                  <Row label="Closing costs" value={r.closingCosts} muted />
                  <Row label="Total cash invested" value={r.cashInvested} strong />
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Equity build-up" subtitle="Loan balance vs owner equity at year end (with appreciation)">
            <div className="mb-3">
              <Legend items={[{ label: "Loan balance", color: C.loan }, { label: "Equity", color: C.equity }]} />
            </div>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%">
                  <CartesianGrid stroke="var(--color-line)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "var(--color-dim)", fontSize: 11 }} axisLine={{ stroke: "var(--color-line)" }} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={{ fill: "var(--color-dim)", fontSize: 11 }} axisLine={false} tickLine={false} width={64} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.03)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const y = payload[0].payload as (typeof chart)[number];
                      return (
                        <TooltipBox
                          title={`Year ${y.year}`}
                          rows={[
                            { label: "Property value", value: fmtUsd(y.propertyValue) },
                            { label: "Loan balance", value: fmtUsd(y.endBalance), color: C.loan },
                            { label: "Equity", value: fmtUsd(y.equity), color: C.equity },
                            { label: "Cumulative cash flow", value: fmtUsd(y.cumulativeCashFlow) },
                          ]}
                        />
                      );
                    }}
                  />
                  <Bar dataKey="loan" stackId="v" fill={C.loan} stroke="var(--color-panel)" strokeWidth={1} />
                  <Bar dataKey="equity" stackId="v" fill={C.equity} radius={[4, 4, 0, 0]} stroke="var(--color-panel)" strokeWidth={1} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      </div>

      <Panel title="10-year amortization & equity schedule" bodyClass="overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="text-right eyebrow">
              <th className="py-2 text-left font-medium">Year</th>
              <th className="py-2 font-medium">Begin balance</th>
              <th className="py-2 font-medium">Interest</th>
              <th className="py-2 font-medium">Principal</th>
              <th className="py-2 font-medium">End balance</th>
              <th className="py-2 font-medium">Property value</th>
              <th className="py-2 font-medium">Equity</th>
              <th className="py-2 font-medium">Cum. cash flow</th>
            </tr>
          </thead>
          <tbody>
            {r.schedule.map((y) => (
              <tr key={y.year} className="num border-t border-line text-right">
                <td className="py-2 text-left">Y{y.year}</td>
                <td className="py-2 text-muted">{fmtUsd(y.beginBalance)}</td>
                <td className="py-2 text-neg">{fmtUsd(y.interest)}</td>
                <td className="py-2 text-pos">{fmtUsd(y.principal)}</td>
                <td className="py-2">{fmtUsd(y.endBalance)}</td>
                <td className="py-2 text-muted">{fmtUsd(y.propertyValue)}</td>
                <td className="py-2">{fmtUsd(y.equity)}</td>
                <td className={`py-2 ${y.cumulativeCashFlow >= 0 ? "text-pos" : "text-neg"}`}>{fmtUsd(y.cumulativeCashFlow)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <ScenarioSimulator fixed={dealEvent} title="Can I afford this deal?" subtitle="The cash you put in, the monthly cash flow and the equity it builds, against your own cash, debts and goals" />
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 eyebrow">{title}</legend>
      <div className="grid grid-cols-2 gap-3">{children}</div>
    </fieldset>
  );
}

function Row({ label, value, strong, muted, tone }: { label: string; value: number; strong?: boolean; muted?: boolean; tone?: boolean }) {
  const color = tone ? (value >= 0 ? "text-pos" : "text-neg") : muted ? "text-muted" : value < 0 ? "text-muted" : "text-fg";
  return (
    <tr className={`border-t ${strong ? "border-line-strong font-medium" : "border-line"}`}>
      <td className={`py-1.5 ${muted ? "text-dim" : "text-muted"} ${strong ? "text-fg" : ""}`}>{label}</td>
      <td className={`num py-1.5 text-right ${color}`}>{value < 0 ? `(${fmtUsd(-value)})` : fmtUsd(value)}</td>
    </tr>
  );
}
