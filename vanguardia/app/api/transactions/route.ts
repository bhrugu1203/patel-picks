import { applyMerchantRule, deleteTransaction, getSettings, insertTransactions, listTransactions, updateTransactions } from "@/lib/db";
import { autoCategorize, CATEGORIES } from "@/lib/defaults";
import type { NewTransaction } from "@/lib/types";

export async function GET() {
  return Response.json({ transactions: listTransactions() });
}

type Incoming = Partial<NewTransaction> & { source?: "manual" | "import" };

function clean(r: Incoming, rules: { merchant: string; category: string }[]): NewTransaction | null {
  const date = String(r.date ?? "").slice(0, 10);
  const description = String(r.description ?? "").trim().slice(0, 200);
  const amount = Number(r.amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !description || !Number.isFinite(amount)) return null;
  const category = String(r.category ?? "").trim() || autoCategorize(description, amount, rules);
  return {
    date,
    description,
    amount: Math.round(amount * 100) / 100,
    category,
    account: String(r.account ?? "").trim() || "Checking",
    // imported rows land in the review queue; hand-entered ones are already reviewed
    reviewed: r.source !== "import",
  };
}

export async function POST(req: Request) {
  const body = (await req.json()) as Incoming | Incoming[];
  const rules = getSettings("rules").rules;
  const rows = (Array.isArray(body) ? body : [body]).map((r) => clean(r, rules));
  const valid = rows.filter((r): r is NewTransaction => r !== null);
  if (!valid.length) return Response.json({ error: "No valid rows (need date YYYY-MM-DD, description, numeric amount)." }, { status: 400 });
  const result = insertTransactions(valid);
  return Response.json({ ...result, invalid: rows.length - valid.length });
}

type Patch = { ids?: number[]; category?: string; reviewed?: boolean; applyToMerchant?: string };

export async function PATCH(req: Request) {
  const p = (await req.json()) as Patch;
  const ids = (p.ids ?? []).filter((n) => Number.isInteger(n));
  if (p.category !== undefined && !(CATEGORIES as readonly string[]).includes(p.category)) {
    return Response.json({ error: "unknown category" }, { status: 400 });
  }
  if (p.applyToMerchant && p.category) {
    const rule = applyMerchantRule(p.applyToMerchant, p.category);
    const reviewed = p.reviewed !== undefined ? updateTransactions(ids, { reviewed: p.reviewed }) : 0;
    return Response.json({ ...rule, reviewed });
  }
  if (!ids.length) return Response.json({ error: "ids required" }, { status: 400 });
  return Response.json({ updated: updateTransactions(ids, { category: p.category, reviewed: p.reviewed }) });
}

export async function DELETE(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return Response.json({ error: "id required" }, { status: 400 });
  return Response.json({ deleted: deleteTransaction(id) });
}
