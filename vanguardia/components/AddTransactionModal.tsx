"use client";

import { useState, type FormEvent } from "react";
import { Button, Modal, Segmented } from "@/components/ui";
import { CATEGORIES, INCOME_CATEGORIES } from "@/lib/defaults";

export function AddTransactionModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const today = new Date();
  const local = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const [form, setForm] = useState({ date: local, description: "", amount: "", flow: "out" as "in" | "out", category: "Groceries", account: "Credit Card" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amt = Math.abs(Number(form.amount));
    if (!form.description.trim() || !amt) {
      setError("Enter a description and a non-zero amount.");
      return;
    }
    setBusy(true);
    const res = await fetch("/api/transactions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ date: form.date, description: form.description, amount: form.flow === "in" ? amt : -amt, category: form.category, account: form.account }),
    });
    setBusy(false);
    if (!res.ok) {
      setError((await res.json()).error ?? "Could not save.");
      return;
    }
    setForm((f) => ({ ...f, description: "", amount: "" }));
    setError("");
    onSaved();
    onClose();
  }

  const input = "field mt-1.5";
  return (
    <Modal open={open} onClose={onClose} title="Add Transaction">
      <form onSubmit={submit} className="space-y-3">
        <Segmented
          value={form.flow}
          onChange={(flow) => setForm((f) => ({ ...f, flow, category: flow === "in" ? "Income" : f.category === "Income" ? "Groceries" : f.category }))}
          options={[{ value: "out", label: "Outflow" }, { value: "in", label: "Inflow" }]}
        />
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11.5px] text-muted">
            Date
            <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={`${input} num`} />
          </label>
          <label className="text-[11.5px] text-muted">
            Amount (USD)
            <input type="number" step="0.01" min="0" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={`${input} num`} placeholder="0.00" />
          </label>
        </div>
        <label className="block text-[11.5px] text-muted">
          Description
          <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={input} placeholder="e.g. Whole Foods Market" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11.5px] text-muted">
            Category
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={input}>
              {CATEGORIES.filter((c) => (form.flow === "in" ? INCOME_CATEGORIES.has(c) || c === "Other" : !INCOME_CATEGORIES.has(c))).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="text-[11.5px] text-muted">
            Account
            <select value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value })} className={input}>
              {["Checking", "Credit Card", "Savings", "Brokerage"].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
        </div>
        {error && <p className="text-[12px] text-neg">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save transaction"}</Button>
        </div>
      </form>
    </Modal>
  );
}
