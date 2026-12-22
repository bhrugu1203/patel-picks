import type { SettingsMap } from "./types";
import { merchantKey } from "./merchant";

export const DEFAULT_SETTINGS: SettingsMap = {
  paycheck: {
    frequency: "biweekly",
    amount: 3450,
    buckets: [
      { id: "needs", name: "Fixed Needs", mode: "pct", value: 50 },
      { id: "hysa", name: "High-Yield Savings", mode: "pct", value: 10 },
      { id: "brokerage", name: "Brokerage / Index Funds", mode: "pct", value: 20 },
      { id: "debt", name: "Debt Paydown", mode: "usd", value: 200 },
      { id: "fun", name: "Guilt-Free Spending", mode: "pct", value: 14 },
    ],
  },
  projection: { principal: 480000, monthly: 2500, annualReturn: 7, inflation: 2.8, years: 25 },
  deal: {
    price: 425000,
    downPct: 25,
    closingPct: 3,
    rate: 6.875,
    termYears: 30,
    rent: 3400,
    vacancyPct: 6,
    taxesAnnual: 5400,
    insuranceAnnual: 1850,
    maintenancePct: 6,
    capexPct: 5,
    managementPct: 0,
    appreciationPct: 3,
  },
  profile: {
    grossAnnualIncome: 128000,
    targetAllocation: { cash: 8, equities: 42, realEstate: 50 },
  },
  budgets: {
    monthly: {
      Housing: 3790,
      "Debt Payment": 700,
      Utilities: 350,
      Insurance: 150,
      Subscriptions: 85,
      Groceries: 650,
      Dining: 450,
      Transportation: 200,
      Shopping: 300,
      Health: 75,
      Travel: 250,
      "Property Expense": 150,
      Other: 100,
    },
  },
  rules: { rules: [] },
  advisor: {
    intakeComplete: false,
    filingStatus: "single",
    dependents: 0,
    incomeStability: "stable",
    riskTolerance: "balanced",
    stateTaxRate: 3.07,
    contrib401kPct: 4,
    employerMatchPct: 100,
    employerMatchLimitPct: 5,
    hsaEligible: true,
    hsaCoverage: "self",
    hsaYtd: 1200,
    rothIraYtd: 0,
    cashApy: 0.5,
    fedWithheldPerPaycheck: 640,
    debts: [
      { id: "d-card", name: "Credit card", kind: "card", balance: 4200, apr: 24.49, minPayment: 120 },
      { id: "d-auto", name: "Toyota Financial auto loan", kind: "auto", balance: 16800, apr: 6.49, minPayment: 412 },
      { id: "d-student", name: "Nelnet student loan", kind: "student", balance: 22400, apr: 5.25, minPayment: 285 },
    ],
    holdings: [
      { id: "h-1", name: "401(k) S&P 500 index fund", balance: 118000, expenseRatio: 0.03 },
      { id: "h-2", name: "401(k) target-date 2055 (active)", balance: 46000, expenseRatio: 0.62 },
      { id: "h-3", name: "Brokerage total-market ETF", balance: 72000, expenseRatio: 0.03 },
    ],
    coverage: { lifeInsurance: false, disability: true, will: false, beneficiaries: true },
  },
  goals: {
    goals: [
      { id: "g-emergency", name: "Emergency fund top-up", target: 45000, saved: 38200, monthly: 600, color: "#00a888" },
      { id: "g-japan", name: "Japan trip", target: 7500, saved: 2850, monthly: 450, color: "#9887ef" },
      { id: "g-roof", name: "418 Maple roof reserve", target: 14000, saved: 6100, monthly: 350, color: "#e76624" },
      { id: "g-car", name: "Next car down payment", target: 12000, saved: 1900, monthly: 250, color: "#338ced" },
    ],
  },
};

export const CATEGORIES = [
  "Income",
  "Rental Income",
  "Investment Income",
  "Housing",
  "Debt Payment",
  "Utilities",
  "Groceries",
  "Dining",
  "Transportation",
  "Shopping",
  "Subscriptions",
  "Insurance",
  "Travel",
  "Health",
  "Property Expense",
  "Other",
] as const;

export const INCOME_CATEGORIES = new Set(["Income", "Rental Income", "Investment Income"]);
export const DEBT_SERVICE_CATEGORIES = new Set(["Housing", "Debt Payment"]);

/** Keyword rules used to auto-categorize imported rows that have no category. */
export const CATEGORY_RULES: [RegExp, string][] = [
  [/payroll|direct dep|salary|paycheck/i, "Income"],
  [/dividend|interest paid|int earned/i, "Investment Income"],
  [/rent\b.*(unit|apt)|tenant/i, "Rental Income"],
  [/mortgage|rent\b|hoa/i, "Housing"],
  [/loan|navient|sallie|nelnet|auto pay.*finance|credit card pmt/i, "Debt Payment"],
  [/peco|electric|water|gas co|comcast|xfinity|verizon|t-mobile|at&t|internet/i, "Utilities"],
  [/whole foods|trader joe|giant|wegmans|safeway|kroger|aldi|grocery|costco/i, "Groceries"],
  [/restaurant|cafe|coffee|starbucks|doordash|uber eats|grubhub|chipotle|sweetgreen|bar\b|pizza|grill/i, "Dining"],
  [/shell|exxon|sunoco|wawa|chevron|bp\b|uber|lyft|septa|parking|toll/i, "Transportation"],
  [/netflix|spotify|hulu|disney|apple\.com|icloud|youtube|gym|equinox|planet fitness|adobe/i, "Subscriptions"],
  [/amazon|target|walmart|best buy|nike|zara|uniqlo|etsy/i, "Shopping"],
  [/geico|state farm|progressive|allstate|insurance/i, "Insurance"],
  [/delta|united|american air|southwest|airbnb|marriott|hilton|hotel|expedia/i, "Travel"],
  [/cvs|walgreens|pharmacy|dental|medical|clinic|hospital|doctor/i, "Health"],
  [/home depot|lowe'?s|plumb|hvac|repair/i, "Property Expense"],
];

export function autoCategorize(description: string, amount: number, userRules: { merchant: string; category: string }[] = []): string {
  const key = merchantKey(description);
  const hit = userRules.find((r) => r.merchant === key);
  if (hit) return hit.category;
  for (const [re, cat] of CATEGORY_RULES) if (re.test(description)) return cat;
  return amount > 0 ? "Income" : "Other";
}
