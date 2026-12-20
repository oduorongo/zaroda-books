import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import {
  PRINT_PARTS, PRINT_PART_LABEL, isCapitationAccount, monthFingerprints, monthPrintStates,
  type AccountType, type Payment, type PrintPart, type PrintRun,
} from "@/domain";
import { loadBook } from "@/server/book-context";
import { entryMonths, getTxns } from "@/server/queries";
import { monthName } from "@/server/periods";
import {
  acknowledgementDoc, reportDoc, slug, voucherBookDocs, type Loaded, type ReportDoc, type ReportName,
} from "@/server/reports";

async function bookMonths(fyId: string) {
  const rows = await db.select({ month: schema.periods.month }).from(schema.periods)
    .where(eq(schema.periods.financialYearId, fyId));
  return rows.map((r) => r.month.slice(0, 7)).sort();
}

const label = (m: string) => monthName(`${m}-01`);

/** "July 2025 to September 2025, November 2025": runs of consecutive months read as ranges. */
function monthsLabel(months: string[], all: string[]) {
  const runs: string[][] = [];
  for (const m of months) {
    const last = runs.at(-1);
    if (last && all.indexOf(m) === all.indexOf(last.at(-1)!) + 1) last.push(m);
    else runs.push([m]);
  }
  return runs.map((r) => (r.length > 1 ? `${label(r[0])} to ${label(r.at(-1)!)}` : label(r[0]))).join(", ");
}

const parse = <T>(s: string, fallback: T): T => {
  try { return JSON.parse(s) as T; } catch { return fallback; }
};

/** Capitation receipts in the months, those with an enrolment worked out, in date order. */
async function acknowledgedReceipts(loaded: Loaded, months: string[]) {
  const { school, account } = loaded.book;
  if (!isCapitationAccount(school.level, account.type as AccountType)) return [];
  const ids = loaded.txns.filter((t) => t.kind === "receipt" && months.includes(t.date.slice(0, 7))).map((t) => t.id);
  if (!ids.length) return [];
  const rows = await db.select({ id: schema.transactions.id }).from(schema.transactions)
    .where(and(inArray(schema.transactions.id, ids), isNotNull(schema.transactions.enrolment)));
  const withEnrolment = new Set(rows.map((r) => r.id));
  return loaded.txns
    .filter((t) => withEnrolment.has(t.id))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => t.id);
}

export async function printPage(accountId: string) {
  const book = await loadBook(accountId);
  const [txns, months, rows] = await Promise.all([
    getTxns(book.fy.id),
    bookMonths(book.fy.id),
    db.select({ run: schema.printRuns, by: schema.users.name }).from(schema.printRuns)
      .innerJoin(schema.users, eq(schema.users.id, schema.printRuns.printedBy))
      .where(eq(schema.printRuns.accountId, accountId))
      .orderBy(desc(schema.printRuns.printedAt))
      .limit(100),
  ]);
  const runs = rows.map(({ run, by }) => ({
    id: run.id,
    by,
    printedAt: run.printedAt.toISOString(),
    months: parse<string[]>(run.months, []),
    parts: parse<PrintPart[]>(run.parts, []),
    fingerprints: parse<Record<string, string>>(run.fingerprints, {}),
  }));
  const current = monthFingerprints({ cash: book.fy.openingCash, bank: book.fy.openingBank }, txns, months);
  const withEntries = entryMonths(txns);
  return {
    book,
    months,
    withEntries,
    states: monthPrintStates(months, current, runs satisfies PrintRun[]),
    runs: runs.map(({ fingerprints: _, ...r }) => r),
    capitation: isCapitationAccount(book.school.level, book.account.type as AccountType),
    labels: Object.fromEntries(months.map((m) => [m, label(m)])),
  };
}

const ONE_PER_MONTH: Partial<Record<PrintPart, ReportName>> = {
  "cash-book": "cash-book", "trial-balance": "trial-balance",
};
const AS_AT_LAST: Partial<Record<PrintPart, ReportName>> = {
  ledger: "ledger", "cash-flow": "cash-flow", "bank-reconciliation": "bank-reconciliation",
};

/**
 * The whole printed set as one list of pages: a contents page, then each part in filing order. Vouchers run
 * first to last, so a printer that stacks face up hands them back with the last voucher on top.
 */
export async function printPackDocs(accountId: string, askedMonths: string[], askedParts: string[]): Promise<ReportDoc[]> {
  const book = await loadBook(accountId);
  const [txns, all] = await Promise.all([getTxns(book.fy.id), bookMonths(book.fy.id)]);
  const loaded: Loaded = { book, txns };
  const months = all.filter((m) => askedMonths.includes(m));
  const parts = PRINT_PARTS.filter((p) => askedParts.includes(p));
  if (!months.length || !parts.length) return [];

  const payments = txns
    .filter((t): t is Payment => t.kind === "payment" && months.includes(t.date.slice(0, 7)))
    .sort((a, b) => Number(a.vrNo ?? 0) - Number(b.vrNo ?? 0));
  const receipts = parts.includes("acknowledgements") ? await acknowledgedReceipts(loaded, months) : [];
  const last = months.at(-1)!;

  const docsFor = async (part: PrintPart): Promise<ReportDoc[]> => {
    const monthly = ONE_PER_MONTH[part];
    if (monthly) return Promise.all(months.map((m) => reportDoc(accountId, monthly, m, loaded)));
    const asAt = AS_AT_LAST[part];
    if (asAt) return [await reportDoc(accountId, asAt, last, loaded)];
    if (part === "vouchers") {
      return payments.length ? voucherBookDocs(accountId, { ids: payments.map((p) => p.id) }, loaded) : [];
    }
    return Promise.all(receipts.map((id) => acknowledgementDoc(accountId, id, loaded)));
  };
  const body = await Promise.all(parts.map(async (p) => (await docsFor(p)).map((d) => ({ ...d, part: p }))));

  const covers = (part: PrintPart): string => {
    if (part === "bank-reconciliation") return `As at ${label(last)}`;
    if (part in AS_AT_LAST) return `Year to date, as at ${label(last)}`;
    if (part === "vouchers") {
      return payments.length
        ? `${payments.length} voucher${payments.length === 1 ? "" : "s"}, VR ${payments[0].vrNo ?? "—"} to VR ${payments.at(-1)!.vrNo ?? "—"}`
        : "No payments in these months";
    }
    if (part === "acknowledgements") return receipts.length ? `${receipts.length} capitation receipt${receipts.length === 1 ? "" : "s"}` : "No capitation receipts in these months";
    return monthsLabel(months, all);
  };

  const { school, account, fy } = book;
  const cover: ReportDoc = {
    title: "Books of accounts",
    school: school.name,
    level: school.level,
    account: account.name,
    fyLabel: fy.label,
    period: monthsLabel(months, all),
    landscape: false,
    contents: parts,
    filename: slug(`${school.name} ${account.name} books ${months[0]} to ${last}`),
    sections: [
      {
        heading: "Contents",
        columns: ["Part", "Covers", "Pages"],
        rows: parts.map((p, i) => [PRINT_PART_LABEL[p], covers(p), body[i].length ? "" : "—"]),
        note: "Page numbers run through the whole printed set and are shown at the foot of every page.",
      },
      {
        columns: ["", "Name", "Signature", "Date"],
        rows: [["Prepared by (bursar / accountant)", "", "", ""], ["Checked by (head of institution)", "", "", ""]],
        signatures: true,
      },
    ],
  };
  return [cover, ...body.flat()];
}

export async function recordPrint(accountId: string, askedMonths: string[], askedParts: string[]) {
  const { user, fy } = await loadBook(accountId, { write: true });
  const [txns, all] = await Promise.all([getTxns(fy.id), bookMonths(fy.id)]);
  const months = all.filter((m) => askedMonths.includes(m));
  const parts = PRINT_PARTS.filter((p) => askedParts.includes(p));
  if (!months.length || !parts.length) return;
  const fingerprints = monthFingerprints({ cash: fy.openingCash, bank: fy.openingBank }, txns, months);
  const [row] = await db.insert(schema.printRuns).values({
    accountId, months: JSON.stringify(months), parts: JSON.stringify(parts),
    fingerprints: JSON.stringify(fingerprints), printedBy: user.id,
  }).returning({ id: schema.printRuns.id });
  await db.insert(schema.auditLog).values({
    orgId: user.orgId, userId: user.id, action: "books.printed", entity: "print_run", entityId: row.id,
    after: JSON.stringify({ months, parts }),
  });
}
