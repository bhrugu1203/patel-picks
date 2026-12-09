// Deterministic seed data, anchored to the day the database is first created.
import type { NewTransaction, Snapshot } from "./types";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const round2 = (n: number) => Math.round(n * 100) / 100;

function utcToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

export function seedSnapshots(): Snapshot[] {
  const rand = mulberry32(155);
  const gauss = () => {
    const u = Math.max(rand(), 1e-9);
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const today = utcToday();
  // last Friday on or before today
  const lastFriday = addDays(today, -((today.getUTCDay() + 2) % 7));
  const weeks = 156;
  let equities = 186000;
  let index = 100;
  let cash = 31500;
  let realEstate = 712000;
  let liabilities = 641000;
  const out: Snapshot[] = [];
  for (let w = weeks; w >= 0; w--) {
    const date = addDays(lastFriday, -7 * w);
    if (w !== weeks) {
      const ret = 0.085 / 52 + (0.15 / Math.sqrt(52)) * gauss();
      equities = equities * (1 + ret) + 1100 + 120 * gauss();
      index *= 1 + ret;
      cash = Math.max(12000, cash + 110 + 900 * gauss());
      realEstate *= 1 + 0.038 / 52 + 0.002 * gauss();
      liabilities = Math.max(0, liabilities - 265);
    }
    out.push({
      date: iso(date),
      cash: Math.round(cash),
      equities: Math.round(equities),
      realEstate: Math.round(realEstate),
      liabilities: Math.round(liabilities),
      equityIndex: round2(index),
    });
  }
  return out;
}

type Recurring = { day: number; description: string; amount: number | [number, number]; category: string; account: string };

const MONTHLY: Recurring[] = [
  { day: 1, description: "MORTGAGE PMT - PRIMARY RESIDENCE", amount: -2150, category: "Housing", account: "Checking" },
  { day: 2, description: "EQUINOX MEMBERSHIP", amount: -49, category: "Subscriptions", account: "Credit Card" },
  { day: 3, description: "RENT RECEIVED - 418 MAPLE AVE UNIT B", amount: 2250, category: "Rental Income", account: "Checking" },
  { day: 5, description: "MORTGAGE PMT - 418 MAPLE AVE", amount: -1640, category: "Housing", account: "Checking" },
  { day: 7, description: "NETFLIX.COM", amount: -15.49, category: "Subscriptions", account: "Credit Card" },
  { day: 9, description: "SPOTIFY USA", amount: -11.99, category: "Subscriptions", account: "Credit Card" },
  { day: 12, description: "TOYOTA FINANCIAL AUTO LOAN", amount: -412, category: "Debt Payment", account: "Checking" },
  { day: 15, description: "PECO ENERGY", amount: [-112, -196], category: "Utilities", account: "Checking" },
  { day: 18, description: "NELNET STUDENT LOAN", amount: -285, category: "Debt Payment", account: "Checking" },
  { day: 20, description: "COMCAST XFINITY", amount: -79.99, category: "Utilities", account: "Credit Card" },
  { day: 21, description: "VERIZON WIRELESS", amount: -95.4, category: "Utilities", account: "Credit Card" },
  { day: 22, description: "GEICO AUTO INSURANCE", amount: -146.5, category: "Insurance", account: "Checking" },
  { day: 26, description: "ICLOUD STORAGE", amount: -2.99, category: "Subscriptions", account: "Credit Card" },
];

const GROCERS = ["WHOLE FOODS MARKET", "TRADER JOE'S", "GIANT FOOD STORES", "WEGMANS"];
const DINING = ["SWEETGREEN", "CHIPOTLE", "STARBUCKS", "LA COLOMBE COFFEE", "DOORDASH", "PIZZERIA BEDDIA", "ZAHAV RESTAURANT", "FEDERAL DONUTS"];
const GAS = ["WAWA FUEL", "SUNOCO", "SHELL OIL"];
const SHOP = ["AMAZON.COM", "TARGET", "UNIQLO", "BEST BUY", "HOME GOODS"];

export function seedTransactions(): NewTransaction[] {
  const rand = mulberry32(8675309);
  const between = (a: number, b: number) => round2(a + (b - a) * rand());
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const today = utcToday();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 6, 1));
  const tx: NewTransaction[] = [];
  const add = (d: Date, description: string, amount: number, category: string, account: string) =>
    tx.push({ date: iso(d), description, amount: round2(amount), category, account });

  // bi-weekly payroll on Fridays
  let payday = addDays(start, (5 - start.getUTCDay() + 7) % 7);
  while (payday <= today) {
    add(payday, "ACME ANALYTICS PAYROLL DIRECT DEP", 3450, "Income", "Checking");
    payday = addDays(payday, 14);
  }

  for (let d = new Date(start); d <= today; d = addDays(d, 1)) {
    const dom = d.getUTCDate();
    const dow = d.getUTCDay();
    const month = d.getUTCMonth();
    for (const r of MONTHLY) {
      if (r.day === dom) {
        const amt = Array.isArray(r.amount) ? between(r.amount[0], r.amount[1]) : r.amount;
        add(d, r.description, amt, r.category, r.account);
      }
    }
    if (dow === 6) add(d, pick(GROCERS), -between(92, 188), "Groceries", "Credit Card");
    if ((dow === 3 || dow === 5 || dow === 0) && rand() < 0.75) add(d, pick(DINING), -between(14, 92), "Dining", "Credit Card");
    if (dom % 9 === 0) add(d, pick(GAS), -between(41, 69), "Transportation", "Credit Card");
    if (rand() < 0.09) add(d, pick(SHOP), -between(18, 165), "Shopping", "Credit Card");
    if (dom === 28 && month % 3 === 2) add(d, "VANGUARD DIVIDEND REINVEST", between(380, 460), "Investment Income", "Brokerage");
    if (rand() < 0.012) add(d, "CVS PHARMACY", -between(12, 64), "Health", "Credit Card");
    if (rand() < 0.01) add(d, "HOME DEPOT - 418 MAPLE REPAIR", -between(85, 420), "Property Expense", "Checking");
  }
  // a couple of one-off travel charges
  const travel1 = addDays(start, 74);
  add(travel1, "DELTA AIR LINES", -486.2, "Travel", "Credit Card");
  add(addDays(travel1, 2), "AIRBNB * HMQ2X", -612.5, "Travel", "Credit Card");

  return tx.sort((a, b) => a.date.localeCompare(b.date));
}
