// Merchant normalization: a stable key for grouping (recurring detection, rules)
// and a readable display name for the ledger.

const NOISE = /\b(POS|ACH|DEBIT|PURCHASE|CHECKCARD|RECURRING|PAYMENT ID|WEB ID)\b/g;

export function merchantKey(description: string): string {
  return description
    .toUpperCase()
    .replace(/\*.*$/, "") // AIRBNB * HMQ2X -> AIRBNB
    .replace(/#\s?\d+/g, "")
    .replace(/\b\d{4,}\b/g, "")
    .replace(/\.(COM|NET|IO)\b/g, "")
    .replace(NOISE, "")
    .replace(/[^A-Z0-9&' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ACRONYMS = new Set(["USA", "HOA", "CVS", "BP", "ATM", "LLC", "HYSA", "AT&T", "PECO", "IRS"]);
const WORDS: Record<string, string> = { PMT: "Payment", DEP: "Deposit", DIRECT: "Direct" };

export function merchantName(description: string): string {
  const key = merchantKey(description) || description;
  return key
    .split(" ")
    .map((w) => {
      if (ACRONYMS.has(w)) return w;
      if (WORDS[w]) return WORDS[w];
      if (/^\d/.test(w)) return w;
      return w.charAt(0) + w.slice(1).toLowerCase();
    })
    .join(" ")
    .replace(/'S\b/g, "'s");
}
