// "Can I afford this?": apply life events to the baseline and compare before vs after on
// monthly cash flow, emergency runway, debt-free date and projected net worth.
import type { AdvisorSettings, Debt } from "../types";
import { monthlyPayment } from "../finance";
import { fmtSignedUsd, fmtUsd } from "../format";
import type { Baseline } from "./baseline";
import { simulatePayoff } from "./debt";
import { EXPECTED_RETURN, type MathTrace, balanceAfter, fvLump, monthsFrom } from "./math";
import { taxFor } from "./waterfall";

export type LifeEvent =
  | { id: string; type: "car"; label: string; price: number; down: number; apr: number; termMonths: number; extraMonthly: number }
  | { id: string; type: "income"; label: string; annualChange: number }
  | { id: string; type: "housing"; label: string; monthlyChange: number; upfront: number }
  | { id: string; type: "recurring"; label: string; monthly: number }
  | { id: string; type: "lump"; label: string; amount: number }
  /** A financed property: cash in today, net monthly cash flow (after debt service), equity = value − loan. */
  | { id: string; type: "property"; label: string; price: number; cashIn: number; loan: number; rate: number; termYears: number; monthlyCashFlow: number; appreciation: number };

export type ScenarioSide = {
  cashFlow: number; // monthly surplus
  cash: number; // liquid cash right after the events (negative = not enough cash)
  runway: number; // months of essentials covered by liquid cash
  debtFreeMonths: number | null; // non-mortgage debt, minimums + surplus (avalanche); null = never
  netWorth5: number;
  netWorth10: number;
};

export type ScenarioResult = { before: ScenarioSide; after: ScenarioSide; math: MathTrace[] };

const CAR_DEPRECIATION = 0.15; // per year, typical for a new car's first decade

/**
 * Month-by-month: the debt budget (minimums + surplus) pays debts avalanche-style; whatever it does not need,
 * including minimums freed by payoffs, is invested at the expected return. Equities compound alongside.
 */
function side(b: Baseline, a: AdvisorSettings, opts: { surplus: number; cash: number; essential: number; debts: Debt[]; existingDebt: number; assets: (y: number) => number }): ScenarioSide {
  const r = EXPECTED_RETURN[a.riskTolerance];
  const rm = r / 100 / 12;
  const payoff = opts.debts.length ? simulatePayoff(opts.debts, Math.max(0, opts.surplus), "avalanche") : null;
  const mins = opts.debts.reduce((s, d) => s + d.minPayment, 0);
  const available = mins + opts.surplus;
  const portfolio: number[] = [0];
  for (let m = 1; m <= 120; m++) {
    const paid = payoff?.payments[m - 1] ?? 0;
    portfolio.push(portfolio[m - 1] * (1 + rm) + (available - paid));
  }
  const debtAt = (y: number) => (payoff ? payoff.balances[Math.min(payoff.balances.length - 1, y * 12)] : 0);
  const nw = (y: number) => b.netWorth - (b.liquidCash - opts.cash) + (fvLump(b.equities, r, y) - b.equities) + portfolio[y * 12] + (opts.existingDebt - debtAt(y)) + opts.assets(y);
  return {
    cashFlow: opts.surplus,
    cash: opts.cash,
    runway: opts.essential > 0 ? Math.max(0, opts.cash) / opts.essential : 0,
    debtFreeMonths: payoff ? (payoff.feasible ? payoff.months : null) : 0,
    netWorth5: nw(5),
    netWorth10: nw(10),
  };
}

export function runScenario(b: Baseline, a: AdvisorSettings, events: LifeEvent[]): ScenarioResult {
  const tax = taxFor(b, a);
  const keep = 1 - tax.marginalCombined - 0.0765; // share of a gross raise that reaches take-home
  let dSurplus = 0;
  let dCash = 0;
  let dEssential = 0;
  const newDebts: Debt[] = [];
  const assets: ((y: number) => number)[] = [];
  const traces: MathTrace[] = [];

  for (const e of events) {
    if (e.type === "car") {
      const loan = Math.max(0, e.price - e.down);
      const pmt = monthlyPayment(loan, e.apr, e.termMonths / 12);
      dCash -= e.down;
      dSurplus -= e.extraMonthly; // insurance, fuel, maintenance above today's
      dEssential += e.extraMonthly;
      if (loan > 0) newDebts.push({ id: e.id, name: e.label, kind: "auto", balance: loan, apr: e.apr, minPayment: pmt });
      assets.push((y) => e.price * Math.pow(1 - CAR_DEPRECIATION, y));
      traces.push({
        id: e.id,
        title: e.label,
        formula: "Payment = L·r ÷ (1 − (1 + r)^−n); value after y years = price × (1 − 15%)^y",
        inputs: [
          { label: "Price", value: fmtUsd(e.price) },
          { label: "Down payment", value: fmtUsd(e.down) },
          { label: "APR / term", value: `${e.apr}% · ${e.termMonths} mo` },
          { label: "Extra running costs", value: `${fmtUsd(e.extraMonthly)}/mo` },
        ],
        steps: [`Loan ${fmtUsd(loan)} → ${fmtUsd(pmt)}/mo`, `Value in 5 years: ${fmtUsd(e.price * Math.pow(1 - CAR_DEPRECIATION, 5))}`],
        result: `${fmtUsd(pmt + e.extraMonthly)}/mo all-in`,
      });
    } else if (e.type === "income") {
      const net = (e.annualChange * keep) / 12;
      dSurplus += net;
      traces.push({
        id: e.id,
        title: e.label,
        formula: "Monthly take-home change = gross change × (1 − marginal federal − state − FICA) ÷ 12",
        inputs: [
          { label: "Gross change", value: `${fmtSignedUsd(e.annualChange)}/yr` },
          { label: "Kept per $1", value: `${(keep * 100).toFixed(1)}¢` },
        ],
        steps: [`${fmtSignedUsd(e.annualChange)} × ${keep.toFixed(3)} ÷ 12 = ${fmtSignedUsd(net)}/mo`],
        result: `${fmtSignedUsd(net)}/mo take-home`,
      });
    } else if (e.type === "housing") {
      dSurplus -= e.monthlyChange;
      dEssential += e.monthlyChange;
      dCash -= e.upfront;
      traces.push({
        id: e.id,
        title: e.label,
        formula: "Surplus and essential spending both move by the housing change; upfront costs come out of cash",
        inputs: [
          { label: "Monthly change", value: `${fmtSignedUsd(e.monthlyChange)}/mo` },
          { label: "Upfront (deposit, moving)", value: fmtUsd(e.upfront) },
        ],
        steps: [],
        result: `${fmtSignedUsd(-e.monthlyChange)}/mo cash flow`,
      });
    } else if (e.type === "property") {
      dCash -= e.cashIn;
      dSurplus += e.monthlyCashFlow;
      // closing costs are spent; the down payment becomes equity that grows with the price and the paydown
      assets.push((y) => e.price * Math.pow(1 + e.appreciation / 100, y) - balanceAfter(e.loan, e.rate, e.termYears, y * 12));
      traces.push({
        id: e.id,
        title: e.label,
        formula: "Equity(y) = price × (1 + appreciation)^y − loan balance after y years; cash flow is net of the mortgage",
        inputs: [
          { label: "Price", value: fmtUsd(e.price) },
          { label: "Cash in (down + closing)", value: fmtUsd(e.cashIn) },
          { label: "Loan", value: `${fmtUsd(e.loan)} @ ${e.rate}% · ${e.termYears}y` },
          { label: "Net cash flow", value: `${fmtSignedUsd(e.monthlyCashFlow)}/mo` },
          { label: "Appreciation", value: `${e.appreciation}%/yr` },
        ],
        steps: [
          `Equity today: ${fmtUsd(e.price - e.loan)}`,
          `Equity in 10 years: ${fmtUsd(e.price * Math.pow(1 + e.appreciation / 100, 10) - balanceAfter(e.loan, e.rate, e.termYears, 120))}`,
        ],
        result: `${fmtSignedUsd(-e.cashIn)} cash today, ${fmtSignedUsd(e.monthlyCashFlow)}/mo`,
      });
    } else if (e.type === "recurring") {
      dSurplus -= e.monthly;
      traces.push({ id: e.id, title: e.label, formula: "Surplus − new bill", inputs: [{ label: "Bill", value: `${fmtUsd(e.monthly)}/mo` }], steps: [`${fmtUsd(e.monthly * 12)}/yr`], result: `${fmtSignedUsd(-e.monthly)}/mo` });
    } else {
      dCash -= e.amount;
      traces.push({ id: e.id, title: e.label, formula: "Cash − purchase", inputs: [{ label: "Amount", value: fmtUsd(e.amount) }], steps: [], result: `${fmtSignedUsd(-e.amount)} cash today` });
    }
  }

  const debts = a.debts.filter((d) => d.balance > 0);
  // the new loan's payment comes out of the surplus too
  const newPayments = newDebts.reduce((s, d) => s + d.minPayment, 0);
  const existingDebt = debts.reduce((s, d) => s + d.balance, 0);
  const before = side(b, a, { surplus: b.surplus, cash: b.liquidCash, essential: b.essential.total, debts, existingDebt, assets: () => 0 });
  const after = side(b, a, {
    surplus: b.surplus + dSurplus - newPayments,
    cash: b.liquidCash + dCash,
    essential: b.essential.total + dEssential + newPayments,
    debts: [...debts, ...newDebts],
    existingDebt,
    assets: (y) => assets.reduce((s, f) => s + f(y), 0),
  });

  traces.unshift({
    id: "scenario",
    title: "Before vs after",
    formula: "Monthly: debts paid avalanche from minimums + surplus; the rest is invested. NW(t) = NW today − cash spent + equity growth + invested surplus + debt paid down + event assets",
    inputs: [
      { label: "Monthly surplus", value: `${fmtUsd(before.cashFlow)} → ${fmtUsd(after.cashFlow)}` },
      { label: "Liquid cash", value: `${fmtUsd(b.liquidCash)} → ${fmtUsd(b.liquidCash + dCash)}` },
      { label: "Essential spending", value: `${fmtUsd(b.essential.total)} → ${fmtUsd(b.essential.total + dEssential + newPayments)}` },
      { label: "Assumed return", value: `${EXPECTED_RETURN[a.riskTolerance]}%` },
    ],
    steps: [
      `Runway ${before.runway.toFixed(1)} → ${after.runway.toFixed(1)} months`,
      `Debt-free ${fmtDebtFree(b.asOf, before.debtFreeMonths)} → ${fmtDebtFree(b.asOf, after.debtFreeMonths)}`,
      `Net worth in 10 years ${fmtUsd(before.netWorth10)} → ${fmtUsd(after.netWorth10)}`,
    ],
    result: `${fmtSignedUsd(after.cashFlow - before.cashFlow)}/mo cash flow`,
    impact: `${fmtSignedUsd(after.netWorth10 - before.netWorth10)} net worth in 10 years`,
  });

  return { before, after, math: traces };
}

export function fmtDebtFree(asOf: string, months: number | null): string {
  if (months === null) return "Never";
  if (months === 0) return "Now";
  return monthsFrom(asOf, months);
}
