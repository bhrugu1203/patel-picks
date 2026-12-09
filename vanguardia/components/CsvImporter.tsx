"use client";

import { useMemo, useRef, useState, type DragEvent } from "react";
import Papa from "papaparse";
import { CheckCircle2, Download, FileSpreadsheet, UploadCloud, X } from "lucide-react";
import { Button, PageHeader, Panel, Segmented } from "@/components/ui";
import { autoCategorize } from "@/lib/defaults";
import { guessColumn, parseAmount, parseDate, SAMPLE_CSV } from "@/lib/csv";
import { fmtDate, fmtUsd2 } from "@/lib/format";
import { addDaysIso, localToday } from "@/lib/analytics";
import { StatementChecks } from "@/components/planner/StatementChecks";
import { useLedger } from "@/components/useLedger";

type Row = Record<string, string>;
type Mapping = { date: string; description: string; amount: string; debit: string; credit: string; category: string };

export function CsvImporter() {
  const [file, setFile] = useState<{ name: string; headers: string[]; rows: Row[] } | null>(null);
  const [map, setMap] = useState<Mapping>({ date: "", description: "", amount: "", debit: "", credit: "", category: "" });
  const [amountMode, setAmountMode] = useState<"single" | "split">("single");
  const [flip, setFlip] = useState(false);
  const [account, setAccount] = useState("Checking");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ inserted: number; skipped: number; invalid: number } | null>(null);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function load(f: File) {
    setResult(null);
    setError("");
    Papa.parse<Row>(f, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
      complete: (res) => {
        const headers = res.meta.fields ?? [];
        if (!headers.length || !res.data.length) {
          setError("That file has no header row or no data rows.");
          return;
        }
        const debit = guessColumn(headers, [/debit/i, /withdraw/i]);
        const credit = guessColumn(headers, [/credit/i, /deposit/i]);
        const amount = guessColumn(headers, [/^amount$/i, /amount|amt/i]);
        setAmountMode(!amount && debit && credit ? "split" : "single");
        setMap({
          date: guessColumn(headers, [/^date$/i, /trans.*date/i, /post.*date/i, /date/i]),
          description: guessColumn(headers, [/^description$/i, /desc/i, /payee|merchant|name/i, /memo/i]),
          amount,
          debit,
          credit,
          category: guessColumn(headers, [/categ/i]),
        });
        setFile({ name: f.name, headers, rows: res.data });
      },
      error: (err) => setError(err.message),
    });
  }

  const normalized = useMemo(() => {
    if (!file) return [];
    return file.rows.map((r) => {
      const date = map.date ? parseDate(r[map.date] ?? "") : null;
      const description = (map.description ? r[map.description] : "")?.trim() ?? "";
      let amount: number | null;
      if (amountMode === "split") {
        const d = parseAmount(r[map.debit]) ?? 0;
        const c = parseAmount(r[map.credit]) ?? 0;
        amount = map.debit || map.credit ? Math.abs(c) - Math.abs(d) : null;
      } else amount = map.amount ? parseAmount(r[map.amount]) : null;
      if (amount !== null && flip) amount = -amount;
      const rawCat = map.category ? (r[map.category] ?? "").trim() : "";
      const category = rawCat || (amount !== null ? autoCategorize(description, amount) : "Other");
      const valid = !!date && !!description && amount !== null && amount !== 0;
      return { date, description, amount, category, auto: !rawCat, valid };
    });
  }, [file, map, amountMode, flip]);

  const valid = useMemo(() => normalized.filter((r) => r.valid), [normalized]);
  const { tx } = useLedger();
  // before a file is loaded, run the same checks on the ledger's last 90 days
  const checkRows = useMemo(() => {
    if (file) return valid.map((r) => ({ date: r.date!, description: r.description, amount: r.amount!, category: r.category }));
    const since = addDaysIso(localToday(), -90);
    return (tx ?? []).filter((t) => t.date >= since);
  }, [file, valid, tx]);

  async function commit() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/transactions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(valid.map((r) => ({ date: r.date, description: r.description, amount: r.amount, category: r.auto ? "" : r.category, account, source: "import" }))),
    });
    setBusy(false);
    const body = await res.json();
    if (!res.ok) setError(body.error ?? "Import failed.");
    else setResult({ ...body, invalid: body.invalid + (normalized.length - valid.length) });
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) load(f);
  }

  function downloadSample() {
    const url = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample-statement.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const select = "field mt-1.5";
  const columnSelect = (field: keyof Mapping, label: string, optional?: string) => (
    <label key={field} className="block text-[11.5px] text-muted">
      {label}
      <select value={map[field]} onChange={(e) => setMap({ ...map, [field]: e.target.value })} className={select}>
        <option value="">{optional ?? "— select column —"}</option>
        {file?.headers.map((h) => (
          <option key={h} value={h}>{h}</option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Statement Import"
        title="CSV Importer"
        description="Drop a bank or credit-card export, map its columns, preview, and commit to the ledger. Duplicate rows (same date, description and amount) are skipped."
        right={<Button variant="ghost" onClick={downloadSample}><Download size={13} /> Sample CSV</Button>}
      />

      {!file ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          className={`grid cursor-pointer place-items-center rounded-lg border border-dashed px-6 py-20 text-center transition-colors ${drag ? "border-accent bg-accent/5" : "border-line-strong bg-panel hover:border-muted"}`}
        >
          <UploadCloud size={28} className="text-muted" strokeWidth={1.5} />
          <div className="mt-3 text-[14px]">Drag & drop a CSV statement</div>
          <div className="mt-1 text-[12px] text-dim">or click to browse · Chase, Amex, BofA, Schwab, Mint/Copilot exports</div>
          <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
          {error && <div className="mt-4 text-[12px] text-neg">{error}</div>}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Panel
            title={<span className="flex items-center gap-2"><FileSpreadsheet size={14} className="text-accent" /> {file.name}</span>}
            subtitle={`${file.rows.length.toLocaleString()} rows · ${file.headers.length} columns`}
            right={<button onClick={() => { setFile(null); setResult(null); }} aria-label="Remove file" className="text-dim hover:text-fg"><X size={15} /></button>}
            bodyClass="p-5 space-y-4"
          >
            {columnSelect("date", "Date")}
            {columnSelect("description", "Description")}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-muted">
                Amount
                <Segmented value={amountMode} onChange={setAmountMode} options={[{ value: "single", label: "One column" }, { value: "split", label: "Debit / Credit" }]} />
              </div>
              {amountMode === "single" ? (
                columnSelect("amount", "Amount column")
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {columnSelect("debit", "Debit (outflow)", "— none —")}
                  {columnSelect("credit", "Credit (inflow)", "— none —")}
                </div>
              )}
              <label className="mt-2 flex items-center gap-2 text-[11.5px] text-muted">
                <input type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} className="accent-[#338ced]" />
                Flip sign (card exports that list charges as positive)
              </label>
            </div>
            {columnSelect("category", "Category", "Auto-categorize by keywords")}
            <label className="block text-[11.5px] text-muted">
              Account label
              <input value={account} onChange={(e) => setAccount(e.target.value)} className={select} />
            </label>
            <div className="flex items-center justify-between border-t border-line pt-4">
              <span className="num text-[12px] text-muted">
                <span className="text-pos">{valid.length}</span> valid · <span className={normalized.length - valid.length ? "text-warn" : ""}>{normalized.length - valid.length}</span> skipped
              </span>
              <Button variant="primary" onClick={commit} disabled={busy || !valid.length || !!result}>
                {busy ? "Importing…" : `Import ${valid.length} rows`}
              </Button>
            </div>
            {result && (
              <div className="flex items-start gap-2 rounded-md border border-pos/25 bg-pos-bg px-3 py-2.5 text-[12px]">
                <CheckCircle2 size={14} className="mt-0.5 text-pos" />
                <div>
                  Imported <b className="num">{result.inserted}</b> rows into the ledger.
                  {result.skipped > 0 && <> {result.skipped} duplicates skipped.</>}
                  {result.invalid > 0 && <> {result.invalid} unparseable rows ignored.</>}
                </div>
              </div>
            )}
            {error && <div className="text-[12px] text-neg">{error}</div>}
          </Panel>

          <Panel title="Preview" subtitle="Normalized rows as they will be written" className="xl:col-span-2" bodyClass="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-left eyebrow">
                  <th className="px-5 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Description</th>
                  <th className="px-3 py-2.5 font-medium">Category</th>
                  <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {normalized.slice(0, 40).map((r, i) => (
                  <tr key={i} className={`border-t border-line ${r.valid ? "" : "opacity-50"}`}>
                    <td className="num whitespace-nowrap px-5 py-2 text-muted">{r.date ? fmtDate(r.date) : "—"}</td>
                    <td className="max-w-[320px] truncate px-3 py-2">{r.description || "—"}</td>
                    <td className="px-3 py-2">
                      <span className="tag">{r.category}</span>
                      {r.auto && <span className="ml-1.5 text-[11px] text-dim">auto</span>}
                    </td>
                    <td className={`num whitespace-nowrap px-3 py-2 text-right ${r.amount !== null && r.amount > 0 ? "text-pos" : ""}`}>
                      {r.amount === null ? "—" : `${r.amount >= 0 ? "+" : "−"}${fmtUsd2(Math.abs(r.amount))}`}
                    </td>
                    <td className="px-3 py-2 text-[11px]">{r.valid ? <span className="text-pos">ready</span> : <span className="text-warn">needs mapping</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {normalized.length > 40 && <div className="border-t border-line px-5 py-2.5 text-[11px] text-dim">Showing 40 of {normalized.length} rows.</div>}
          </Panel>
        </div>
      )}

      <StatementChecks
        rows={checkRows}
        title={file ? "Statement checks" : "Statement checks · last 90 days"}
        subtitle={file ? `${file.name}: recurring vs one-off, fees and bottlenecks before you import` : "Recurring vs one-off cash flow, fees and bottlenecks in your ledger"}
      />
    </div>
  );
}
