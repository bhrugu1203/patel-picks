import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_SETTINGS } from "./defaults";
import { seedSnapshots, seedTransactions } from "./seed";
import { merchantKey } from "./merchant";
import type { NewTransaction, SettingsKey, SettingsMap, Snapshot, Transaction } from "./types";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "patel-advisor.db");

// Bump when init() gains a migration so a hot-reloaded dev server re-runs it on its cached handle.
const SCHEMA_VERSION = 2;
const g = globalThis as unknown as { __patelAdvisorDb?: DatabaseSync; __patelAdvisorSchema?: number };

function init(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      account TEXT NOT NULL DEFAULT 'Checking',
      reviewed INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date);
    CREATE TABLE IF NOT EXISTS snapshots (
      date TEXT PRIMARY KEY,
      cash REAL NOT NULL,
      equities REAL NOT NULL,
      real_estate REAL NOT NULL,
      liabilities REAL NOT NULL,
      equity_index REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  // migration: databases created before the review queue existed
  const cols = db.prepare("PRAGMA table_info(transactions)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "reviewed")) {
    db.exec("ALTER TABLE transactions ADD COLUMN reviewed INTEGER NOT NULL DEFAULT 1");
    db.prepare("UPDATE transactions SET reviewed = 0 WHERE date >= ?").run(recentCutoff());
  }
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM snapshots").get() as { n: number };
  if (n === 0) {
    db.exec("BEGIN");
    const s = db.prepare("INSERT INTO snapshots VALUES (?, ?, ?, ?, ?, ?)");
    for (const r of seedSnapshots()) s.run(r.date, r.cash, r.equities, r.realEstate, r.liabilities, r.equityIndex);
    const t = db.prepare("INSERT INTO transactions (date, description, amount, category, account, reviewed) VALUES (?, ?, ?, ?, ?, ?)");
    const cutoff = recentCutoff();
    for (const r of seedTransactions()) t.run(r.date, r.description, r.amount, r.category, r.account, r.date >= cutoff ? 0 : 1);
    const st = db.prepare("INSERT OR IGNORE INTO settings VALUES (?, ?)");
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) st.run(k, JSON.stringify(v));
    db.exec("COMMIT");
  }
}

/** Seeded/migrated rows from the last week start in the review queue. */
function recentCutoff(): string {
  const d = new Date();
  d.setDate(d.getDate() - 6);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function getDb(): DatabaseSync {
  if (!g.__patelAdvisorDb) {
    fs.mkdirSync(DB_DIR, { recursive: true });
    g.__patelAdvisorDb = new DatabaseSync(DB_PATH);
  }
  if (g.__patelAdvisorSchema !== SCHEMA_VERSION) {
    init(g.__patelAdvisorDb);
    g.__patelAdvisorSchema = SCHEMA_VERSION;
  }
  return g.__patelAdvisorDb;
}

export function listTransactions(): Transaction[] {
  const rows = getDb()
    .prepare("SELECT id, date, description, amount, category, account, reviewed FROM transactions ORDER BY date DESC, id DESC")
    .all() as unknown as (Omit<Transaction, "reviewed"> & { reviewed: number })[];
  return rows.map((r) => ({ ...r, reviewed: r.reviewed === 1 }));
}

export function insertTransactions(rows: NewTransaction[]): { inserted: number; skipped: number } {
  const db = getDb();
  const exists = db.prepare("SELECT 1 FROM transactions WHERE date = ? AND description = ? AND amount = ? LIMIT 1");
  const ins = db.prepare("INSERT INTO transactions (date, description, amount, category, account, reviewed) VALUES (?, ?, ?, ?, ?, ?)");
  let inserted = 0;
  let skipped = 0;
  db.exec("BEGIN");
  try {
    for (const r of rows) {
      if (exists.get(r.date, r.description, r.amount)) {
        skipped++;
        continue;
      }
      ins.run(r.date, r.description, r.amount, r.category, r.account, r.reviewed === false ? 0 : 1);
      inserted++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return { inserted, skipped };
}

function inTx<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/** Update category and/or review state on a set of rows. Returns rows changed. */
export function updateTransactions(ids: number[], patch: { category?: string; reviewed?: boolean }): number {
  const db = getDb();
  const sets: string[] = [];
  const vals: (string | number)[] = [];
  if (patch.category !== undefined) {
    sets.push("category = ?");
    vals.push(patch.category);
  }
  if (patch.reviewed !== undefined) {
    sets.push("reviewed = ?");
    vals.push(patch.reviewed ? 1 : 0);
  }
  if (!sets.length || !ids.length) return 0;
  const stmt = db.prepare(`UPDATE transactions SET ${sets.join(", ")} WHERE id = ?`);
  return inTx(() => ids.reduce((n, id) => n + Number(stmt.run(...vals, id).changes), 0));
}

/** Save an "always categorize" rule and apply it to every existing row from that merchant. */
export function applyMerchantRule(description: string, category: string): { merchant: string; updated: number } {
  const merchant = merchantKey(description);
  const rules = getSettings("rules").rules.filter((r) => r.merchant !== merchant);
  putSettings("rules", { rules: [...rules, { merchant, category }] });
  const ids = listTransactions()
    .filter((t) => merchantKey(t.description) === merchant)
    .map((t) => t.id);
  return { merchant, updated: updateTransactions(ids, { category }) };
}

export function deleteTransaction(id: number): boolean {
  return Number(getDb().prepare("DELETE FROM transactions WHERE id = ?").run(id).changes) > 0;
}

export function listSnapshots(): Snapshot[] {
  return getDb()
    .prepare(
      "SELECT date, cash, equities, real_estate AS realEstate, liabilities, equity_index AS equityIndex FROM snapshots ORDER BY date ASC",
    )
    .all() as unknown as Snapshot[];
}

export function getSettings<K extends SettingsKey>(key: K): SettingsMap[K] {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  if (!row) return DEFAULT_SETTINGS[key];
  return { ...DEFAULT_SETTINGS[key], ...(JSON.parse(row.value) as SettingsMap[K]) };
}

export function getAllSettings(): SettingsMap {
  return {
    paycheck: getSettings("paycheck"),
    projection: getSettings("projection"),
    deal: getSettings("deal"),
    profile: getSettings("profile"),
    budgets: getSettings("budgets"),
    rules: getSettings("rules"),
    goals: getSettings("goals"),
    advisor: getSettings("advisor"),
  };
}

export function putSettings<K extends SettingsKey>(key: K, value: SettingsMap[K]) {
  getDb().prepare("INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
}
