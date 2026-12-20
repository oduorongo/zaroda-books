import { balancesAfter } from "./balances";
import type { Balances, Txn } from "./types";

/** The parts of a printed set of books, in the order they are filed. */
export const PRINT_PARTS = [
  "cash-book", "ledger", "trial-balance", "cash-flow", "bank-reconciliation", "vouchers", "acknowledgements",
] as const;
export type PrintPart = (typeof PRINT_PARTS)[number];

export const PRINT_PART_LABEL: Record<PrintPart, string> = {
  "cash-book": "Analysed cash book, each month",
  ledger: "Ledger, year to date",
  "trial-balance": "Trial balance, each month",
  "cash-flow": "Cash flow statement, year to date",
  "bank-reconciliation": "Bank reconciliation, last month",
  vouchers: "Payment vouchers, first to last",
  acknowledgements: "Capitation acknowledgements",
};

export interface PrintRun {
  printedAt: string;
  months: string[];
  fingerprints: Record<string, string>;
}

export interface MonthPrintState {
  month: string;
  state: "never" | "printed" | "changed";
  printedAt?: string;
}

/** JSON with object keys sorted at every depth, so the same entry always reads the same. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/** FNV-1a: short, stable, and enough to tell a changed month from an unchanged one. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * What each month's printed pages depend on: the balances brought down into it and its own entries. A change to
 * an earlier month moves the balances, so the later months' pages change too.
 */
export function monthFingerprints(opening: Balances, txns: Txn[], months: string[]): Record<string, string> {
  return Object.fromEntries(months.map((m) => {
    const broughtDown = balancesAfter(opening, txns.filter((t) => t.date.slice(0, 7) < m));
    const entries = txns
      .filter((t) => t.date.slice(0, 7) === m)
      .map(canonical)
      .sort();
    return [m, hash(JSON.stringify([broughtDown.cash, broughtDown.bank, entries]))];
  }));
}

/** Each month judged by the latest print that took it in. */
export function monthPrintStates(months: string[], current: Record<string, string>, runs: PrintRun[]): MonthPrintState[] {
  const latest = [...runs].sort((a, b) => b.printedAt.localeCompare(a.printedAt));
  return months.map((month) => {
    const run = latest.find((r) => r.months.includes(month));
    if (!run) return { month, state: "never" };
    return { month, state: run.fingerprints[month] === current[month] ? "printed" : "changed", printedAt: run.printedAt };
  });
}

/** The months to print next: those with entries never printed, or changed since they were. */
export const newSincePrinted = (states: MonthPrintState[], withEntries: string[]): string[] =>
  states.filter((s) => s.state !== "printed" && withEntries.includes(s.month)).map((s) => s.month);
