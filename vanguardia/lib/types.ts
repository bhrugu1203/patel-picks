import type { MathTrace } from "./planner/math";
export type Transaction = {
  id: number;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // + inflow, - outflow
  category: string;
  account: string;
  reviewed: boolean;
};

/** A row on its way into the ledger. `reviewed` defaults per source (imports land unreviewed). */
export type NewTransaction = Omit<Transaction, "id" | "reviewed"> & { reviewed?: boolean };

export type Snapshot = {
  date: string; // YYYY-MM-DD (weekly)
  cash: number;
  equities: number;
  realEstate: number;
  liabilities: number;
  equityIndex: number; // time-weighted portfolio index (base 100)
};

export type BucketMode = "pct" | "usd";
export type Bucket = { id: string; name: string; mode: BucketMode; value: number };

export type PaycheckSettings = {
  frequency: "weekly" | "biweekly";
  amount: number;
  buckets: Bucket[];
};

export type ProjectionSettings = {
  principal: number;
  monthly: number;
  annualReturn: number;
  inflation: number;
  years: number;
};

export type DealSettings = {
  price: number;
  downPct: number;
  closingPct: number;
  rate: number;
  termYears: number;
  rent: number;
  vacancyPct: number;
  taxesAnnual: number;
  insuranceAnnual: number;
  maintenancePct: number;
  capexPct: number;
  managementPct: number;
  appreciationPct: number;
};

export type ProfileSettings = {
  grossAnnualIncome: number;
  targetAllocation: { cash: number; equities: number; realEstate: number };
};

/** Monthly budget per spending category, in dollars. */
export type BudgetSettings = { monthly: Record<string, number> };

/** "Always categorize this merchant as X" rules, keyed by normalized merchant. */
export type CategoryRule = { merchant: string; category: string };
export type RulesSettings = { rules: CategoryRule[] };

export type Goal = { id: string; name: string; target: number; saved: number; monthly: number; color: string };
export type GoalSettings = { goals: Goal[] };

export type FilingStatus = "single" | "mfj" | "hoh";
export type IncomeStability = "stable" | "variable" | "uncertain";
export type RiskTolerance = "conservative" | "balanced" | "growth";
export type DebtKind = "card" | "auto" | "student" | "personal" | "other";
export type Debt = { id: string; name: string; kind: DebtKind; balance: number; apr: number; minPayment: number };
export type Holding = { id: string; name: string; balance: number; expenseRatio: number };

/** Answers from the advisor intake. Every engine in lib/planner reads from this plus the ledger. */
export type AdvisorSettings = {
  intakeComplete: boolean;
  filingStatus: FilingStatus;
  dependents: number;
  incomeStability: IncomeStability;
  riskTolerance: RiskTolerance;
  stateTaxRate: number; // flat %, applied to wages after pre-tax deferrals
  contrib401kPct: number; // employee deferral, % of salary
  employerMatchPct: number; // employer matches this % of each deferred dollar...
  employerMatchLimitPct: number; // ...on deferrals up to this % of salary
  hsaEligible: boolean;
  hsaCoverage: "self" | "family";
  hsaYtd: number;
  rothIraYtd: number;
  cashApy: number; // % yield on cash holdings
  fedWithheldPerPaycheck: number;
  debts: Debt[];
  holdings: Holding[];
  coverage: { lifeInsurance: boolean; disability: boolean; will: boolean; beneficiaries: boolean };
};

export type SettingsMap = {
  paycheck: PaycheckSettings;
  projection: ProjectionSettings;
  deal: DealSettings;
  profile: ProfileSettings;
  budgets: BudgetSettings;
  rules: RulesSettings;
  goals: GoalSettings;
  advisor: AdvisorSettings;
};
export type SettingsKey = keyof SettingsMap;

export type Delta = { value: number; mom: number | null; yoy: number | null };

export type Kpis = {
  netWorth: Delta;
  freeCashFlow: Delta & { month: string };
  savingsRate: Delta;
  ytdReturn: { value: number; priorYear: number | null };
  dti: Delta;
};

export type FinancialMetrics = {
  asOf: string;
  netWorth: number;
  assets: { cash: number; equities: number; realEstate: number; total: number };
  liabilities: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  avgMonthlyExpenses3m: number;
  freeCashFlow: number;
  savingsRate: number;
  emergencyFundMonths: number;
  dti: number;
  grossMonthlyIncome: number;
  monthlyDebtService: number;
  ytdReturn: number;
  allocation: { cash: number; equities: number; realEstate: number };
  targetAllocation: { cash: number; equities: number; realEstate: number };
  topSpendCategories: { category: string; amount: number }[];
  budget: { month: string; total: number; spent: number; over: { category: string; budget: number; spent: number }[] };
  deal: {
    noi: number;
    capRate: number;
    cashOnCash: number;
    dscr: number;
    monthlyCashFlow: number;
  };
  projection: { years: number; nominalEnd: number; realEnd: number; monthlySwrReal: number };
};

export type InsightSeverity = "positive" | "watch" | "critical";
export type InsightReport = {
  source: "claude" | "rules";
  model?: string;
  note?: string;
  headline: string;
  /** mathRef points at one of `traces` by id: the deterministic calculation the observation explains. */
  observations: { title: string; severity: InsightSeverity; detail: string; mathRef?: string }[];
  actions: string[];
  metrics: FinancialMetrics;
  /** "See the math" traces from the planning engines, keyed by id. */
  traces?: MathTrace[];
  healthScore?: number;
};
