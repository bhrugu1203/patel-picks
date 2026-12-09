// Client-safe helpers for normalizing bank / card CSV exports.

export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return ymd(y, +m[1], +m[2]);
  }
  const t = Date.parse(s);
  if (!Number.isNaN(t)) {
    const d = new Date(t);
    return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  return null;
}

function ymd(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseAmount(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  let s = raw.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[$,\s]/g, "");
  if (/CR$/i.test(s)) s = s.replace(/CR$/i, "");
  if (/DR$/i.test(s)) {
    neg = true;
    s = s.replace(/DR$/i, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -Math.abs(n) : n;
}

export function guessColumn(headers: string[], patterns: RegExp[]): string {
  for (const p of patterns) {
    const h = headers.find((x) => p.test(x));
    if (h) return h;
  }
  return "";
}

export const SAMPLE_CSV = `Date,Description,Amount,Category
11/03/2026,TRADER JOE'S #544,-84.17,
11/04/2026,SEPTA KEY RELOAD,-40.00,Transportation
11/05/2026,CHASE CREDIT CARD PMT,-1250.00,Other
11/06/2026,BLUE BOTTLE COFFEE,-6.75,
11/07/2026,ACME ANALYTICS PAYROLL DIRECT DEP,3450.00,Income
11/08/2026,HULU 877-8244858,-17.99,
11/09/2026,"LOWE'S #1182",-129.44,Property Expense
11/10/2026,INTEREST PAID,12.41,
`;
