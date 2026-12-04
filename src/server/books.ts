// No "server-only" here: the seed script imports this too, so the books are
// opened the same way whether they come from the UI or from a seed.
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { chartFor } from "../domain/vote-heads.ts";
import { previousFinancialYear } from "../domain/financial-year.ts";
import { bookEntitlement, needsSubscriptionMessage, schoolNameKey } from "../domain/subscription.ts";
import type { AccountType, SchoolLevel } from "../domain/vote-heads.ts";

export type { SchoolLevel };

/** The financial year runs 1 July to 30 June. "2026/27" starts 1 July 2026. */
export function financialYearDates(label: string) {
  const startYear = Number(label.slice(0, 4));
  if (!Number.isInteger(startYear)) throw new Error(`Bad financial year label: ${label}`);
  return { startsOn: `${startYear}-07-01`, endsOn: `${startYear + 1}-06-30` };
}

export const monthsOf = (startsOn: string) => {
  const startYear = Number(startsOn.slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => {
    const month = 7 + i;
    const year = month > 12 ? startYear + 1 : startYear;
    return `${year}-${String(month > 12 ? month - 12 : month).padStart(2, "0")}-01`;
  });
};

/**
 * Opens a school's set of books: the school, the account, its vote heads from
 * the chart of accounts, the financial year and its twelve periods. The chart
 * and the periods are fixed at creation and are never renumbered afterwards.
 */
export async function createBook(input: {
  orgId: string;
  schoolName: string;
  level: SchoolLevel;
  accountType: AccountType;
  fyLabel: string;
  openingCash?: number;
  openingBank?: number;
  /**
   * Zaroda Solutions keeping its own books. The subscription is money paid to
   * us, so charging ourselves for it is bookkeeping theatre. Set only from a
   * verified platform_admins row, never from anything a tenant can reach.
   */
  bypassEntitlement?: boolean;
}) {
  const chart = chartFor(input.level, input.accountType);
  if (!chart) {
    throw new Error(`A ${input.level} school has no ${input.accountType} account.`);
  }

  // A school is its name, compared with case, spacing and punctuation taken
  // out. Opening a second book for the same school — operations alongside
  // tuition — reuses it rather than creating another.
  const nameKey = schoolNameKey(input.schoolName);
  if (!nameKey) throw new Error("Enter the name of the school.");

  const [existing] = await db
    .select()
    .from(schema.schools)
    .where(and(
      eq(schema.schools.orgId, input.orgId),
      eq(schema.schools.level, input.level),
      eq(schema.schools.nameKey, nameKey),
    ));

  const school = existing ?? (await db.insert(schema.schools).values({
    orgId: input.orgId,
    name: input.schoolName.trim(),
    level: input.level,
    nameKey,
  }).returning())[0];

  if (!input.bypassEntitlement) {
    await claimEntitlement({
      orgId: input.orgId,
      level: input.level,
      fyLabel: input.fyLabel,
      schoolId: school.id,
    });
  }

  const carried = await carriedForward(school.id, input.accountType, input.fyLabel);

  const [account] = await db.insert(schema.accounts).values({
    schoolId: school.id,
    type: input.accountType,
    name: chart.label,
  }).returning();

  // Heads the school added last year come across after the chart's own.
  const added = carried?.heads.filter((h) => !chart.heads.some((c) => c.code === h.code)) ?? [];
  const voteHeads = await db.insert(schema.voteHeads).values([
    ...chart.heads.map((h) => ({
      accountId: account.id, code: h.code, name: h.name, order: h.order,
    })),
    ...added.map((h, i) => ({
      accountId: account.id, code: h.code, name: h.name, order: chart.heads.length + i + 1,
    })),
  ]).returning();

  const { startsOn, endsOn } = financialYearDates(input.fyLabel);
  const [financialYear] = await db.insert(schema.financialYears).values({
    accountId: account.id,
    label: input.fyLabel,
    startsOn,
    endsOn,
    openingCash: input.openingCash ?? carried?.cash ?? 0,
    openingBank: input.openingBank ?? carried?.bank ?? 0,
  }).returning();

  const periods = await db.insert(schema.periods).values(
    monthsOf(startsOn).map((month) => ({
      financialYearId: financialYear.id,
      month,
      status: "open" as const,
    })),
  ).returning();

  // The circular's figures, so the book opens with the rates in force. They
  // are editable: every disbursement is governed by the circular of the day.
  const idByCode = new Map(voteHeads.map((h) => [h.code, h.id]));
  const rates = chart.heads
    .filter((h) => h.perLearner || h.flat)
    .map((h) => ({
      financialYearId: financialYear.id,
      voteHeadId: idByCode.get(h.code)!,
      perLearner: h.perLearner ?? 0,
      flatAmount: h.flat ?? 0,
    }));
  if (rates.length) await db.insert(schema.voteHeadRates).values(rates);

  return { school, account, voteHeads, financialYear, periods, chart };
}

/**
 * Last year's book of the same account at the same school: the heads the school
 * added to it come across, and once its June is closed, its cash and bank
 * carried down open the new year. While June is still open the new book's
 * opening follows last year's running figures (server/carry-forward.ts).
 */
async function carriedForward(schoolId: string, accountType: AccountType, fyLabel: string) {
  const previous = previousFinancialYear(fyLabel);
  if (!previous) return null;

  const [book] = await db
    .select({ accountId: schema.accounts.id, fyId: schema.financialYears.id, endsOn: schema.financialYears.endsOn })
    .from(schema.accounts)
    .innerJoin(schema.financialYears, eq(schema.financialYears.accountId, schema.accounts.id))
    .where(and(
      eq(schema.accounts.schoolId, schoolId),
      eq(schema.accounts.type, accountType),
      isNull(schema.accounts.archivedAt),
      eq(schema.financialYears.label, previous),
    ));
  if (!book) return null;

  const [june] = await db
    .select()
    .from(schema.periods)
    .where(and(
      eq(schema.periods.financialYearId, book.fyId),
      eq(schema.periods.month, `${book.endsOn.slice(0, 7)}-01`),
    ));
  const closed = june?.status === "closed";

  const heads = await db
    .select({ code: schema.voteHeads.code, name: schema.voteHeads.name })
    .from(schema.voteHeads)
    .where(eq(schema.voteHeads.accountId, book.accountId))
    .orderBy(schema.voteHeads.order);

  return { cash: closed ? june.closingCash ?? 0 : undefined, bank: closed ? june.closingBank ?? 0 : undefined, heads };
}

/**
 * Corrects the financial year a book was opened with. The twelve months are
 * rebuilt, so this is only allowed while the book is empty: moving the year
 * under posted entries would leave them filed in months that no longer exist.
 */
export async function changeFinancialYear(input: {
  accountId: string;
  userId: string;
  orgId: string;
  fyLabel: string;
}) {
  const [fy] = await db
    .select()
    .from(schema.financialYears)
    .where(eq(schema.financialYears.accountId, input.accountId));
  if (!fy) throw new Error("This book has no financial year.");
  if (fy.label === input.fyLabel) return;

  const periods = await db
    .select()
    .from(schema.periods)
    .where(eq(schema.periods.financialYearId, fy.id));

  if (periods.some((p) => p.status === "closed"))
    throw new Error("A month of this book is closed. Reopen it before changing the year.");

  const [{ count } = { count: 0 }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.transactions)
    .where(inArray(schema.transactions.periodId, periods.map((p) => p.id)));

  if (count > 0)
    throw new Error(
      `This book already has ${count} entr${count === 1 ? "y" : "ies"} posted. `
      + "The financial year sets which months exist, so it can only be corrected "
      + "while the book is empty. Delete the entries first, or open a new book.",
    );

  const { startsOn, endsOn } = financialYearDates(input.fyLabel);

  const writes = [
    db.update(schema.financialYears)
      .set({ label: input.fyLabel, startsOn, endsOn })
      .where(eq(schema.financialYears.id, fy.id)),
    db.delete(schema.periods).where(eq(schema.periods.financialYearId, fy.id)),
    db.insert(schema.periods).values(
      monthsOf(startsOn).map((month) => ({
        financialYearId: fy.id,
        month,
        status: "open" as const,
      })),
    ),
    db.insert(schema.auditLog).values({
      orgId: input.orgId,
      userId: input.userId,
      action: "update",
      entity: "financial_year",
      entityId: fy.id,
      before: JSON.stringify({ label: fy.label, startsOn: fy.startsOn, endsOn: fy.endsOn }),
      after: JSON.stringify({ label: input.fyLabel, startsOn, endsOn }),
    }),
  ] as const;
  await db.batch(writes as unknown as Parameters<typeof db.batch>[0]);
}

/**
 * Changes what a book is charged with — Operations to Tuition, and so on —
 * for a school of the same level. Only while the book is empty: the vote
 * heads belong to the account type, and a posted entry names one of them, so
 * changing type under posted entries would leave an entry pointing at a vote
 * head that no longer exists.
 *
 * Refused if the school already keeps a book of the type being moved to —
 * moving into it would silently merge two books under one, which is not
 * what "change the type" means.
 */
export async function changeAccountType(input: {
  accountId: string;
  userId: string;
  orgId: string;
  accountType: AccountType;
}) {
  const [row] = await db
    .select({ account: schema.accounts, school: schema.schools })
    .from(schema.accounts)
    .innerJoin(schema.schools, eq(schema.accounts.schoolId, schema.schools.id))
    .where(and(
      eq(schema.accounts.id, input.accountId),
      eq(schema.schools.orgId, input.orgId),
    ));
  if (!row) throw new Error("Book not found.");
  const { account, school } = row;
  if (account.type === input.accountType) return;

  const chart = chartFor(school.level as SchoolLevel, input.accountType);
  if (!chart) throw new Error(`A ${school.level} school has no ${input.accountType} account.`);

  const [fy] = await db
    .select()
    .from(schema.financialYears)
    .where(eq(schema.financialYears.accountId, input.accountId));
  if (!fy) throw new Error("This book has no financial year.");

  const periodIds = (
    await db.select({ id: schema.periods.id }).from(schema.periods)
      .where(eq(schema.periods.financialYearId, fy.id))
  ).map((p) => p.id);

  const [{ count } = { count: 0 }] = periodIds.length
    ? await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.transactions)
      .where(inArray(schema.transactions.periodId, periodIds))
    : [{ count: 0 }];

  if (count > 0) {
    throw new Error(
      `This book already has ${count} entr${count === 1 ? "y" : "ies"} posted. `
      + "The account type fixes which vote heads exist, so it can only be changed "
      + "while the book is empty. Delete the entries first, or open a new book.",
    );
  }

  // Scoped to this book's own financial year: an account of the target type
  // in a different year is a different year's book, not a collision — every
  // account carries all its years via in-place label updates, so the same
  // school legitimately holds one of each type per year.
  const [already] = await db
    .select({ id: schema.accounts.id })
    .from(schema.accounts)
    .innerJoin(schema.financialYears, eq(schema.financialYears.accountId, schema.accounts.id))
    .where(and(
      eq(schema.accounts.schoolId, school.id),
      eq(schema.accounts.type, input.accountType),
      isNull(schema.accounts.archivedAt),
      eq(schema.financialYears.label, fy.label),
    ));
  if (already) {
    throw new Error(
      `${school.name} already keeps a ${chart.label} book for ${fy.label}. Two books of the same `
      + "type on one school in one year would be indistinguishable — archive the other one first "
      + "if this should replace it.",
    );
  }

  const voteHeadIds = (
    await db.select({ id: schema.voteHeads.id }).from(schema.voteHeads)
      .where(eq(schema.voteHeads.accountId, input.accountId))
  ).map((h) => h.id);

  const newHeads = chart.heads.map((h) => ({
    accountId: input.accountId, code: h.code, name: h.name, order: h.order,
  }));

  const writes = [
    db.update(schema.accounts)
      .set({ type: input.accountType, name: chart.label })
      .where(eq(schema.accounts.id, input.accountId)),
    ...(voteHeadIds.length
      ? [
        db.delete(schema.voteHeadRates).where(inArray(schema.voteHeadRates.voteHeadId, voteHeadIds)),
        db.delete(schema.voteHeads).where(eq(schema.voteHeads.accountId, input.accountId)),
      ]
      : []),
    db.insert(schema.voteHeads).values(newHeads),
    db.insert(schema.auditLog).values({
      orgId: input.orgId,
      userId: input.userId,
      action: "update",
      entity: "account",
      entityId: input.accountId,
      before: JSON.stringify({ type: account.type, name: account.name }),
      after: JSON.stringify({ type: input.accountType, name: chart.label }),
    }),
  ] as const;
  await db.batch(writes as unknown as Parameters<typeof db.batch>[0]);

  // The rates ride on the vote head IDs just inserted, which batch() does not
  // hand back — so they are seeded in a second pass, the same as createBook
  // does when opening a book for the first time.
  const inserted = await db.select().from(schema.voteHeads)
    .where(eq(schema.voteHeads.accountId, input.accountId));
  const idByCode = new Map(inserted.map((h) => [h.code, h.id]));
  const rates = chart.heads
    .filter((h) => h.perLearner || h.flat)
    .map((h) => ({
      financialYearId: fy.id,
      voteHeadId: idByCode.get(h.code)!,
      perLearner: h.perLearner ?? 0,
      flatAmount: h.flat ?? 0,
    }));
  if (rates.length) await db.insert(schema.voteHeadRates).values(rates);
}

/**
 * Hides a book without destroying it. Every entry, period and vote head stays
 * exactly where it is, so a year an auditor asks for later can still be
 * produced, and a book that has been opened stays on the record however the
 * subscription is billed. Archiving is not a way to un-open a book.
 */
export async function archiveBook(input: {
  accountId: string;
  orgId: string;
  userId: string;
}) {
  const [row] = await db
    .select({ account: schema.accounts, school: schema.schools })
    .from(schema.accounts)
    .innerJoin(schema.schools, eq(schema.accounts.schoolId, schema.schools.id))
    .where(and(
      eq(schema.accounts.id, input.accountId),
      eq(schema.schools.orgId, input.orgId),
    ));
  if (!row) throw new Error("Book not found.");
  if (row.account.archivedAt) return;

  await db.batch([
    db.update(schema.accounts)
      .set({ archivedAt: new Date(), archivedBy: input.userId })
      .where(eq(schema.accounts.id, input.accountId)),
    db.insert(schema.auditLog).values({
      orgId: input.orgId,
      userId: input.userId,
      action: "archive",
      entity: "account",
      entityId: input.accountId,
      before: JSON.stringify({ school: row.school.name, account: row.account.name }),
    }),
  ] as unknown as Parameters<typeof db.batch>[0]);
}

export async function restoreBook(input: {
  accountId: string;
  orgId: string;
  userId: string;
}) {
  const [row] = await db
    .select({ id: schema.accounts.id })
    .from(schema.accounts)
    .innerJoin(schema.schools, eq(schema.accounts.schoolId, schema.schools.id))
    .where(and(
      eq(schema.accounts.id, input.accountId),
      eq(schema.schools.orgId, input.orgId),
    ));
  if (!row) throw new Error("Book not found.");

  await db.batch([
    db.update(schema.accounts)
      .set({ archivedAt: null, archivedBy: null })
      .where(eq(schema.accounts.id, input.accountId)),
    db.insert(schema.auditLog).values({
      orgId: input.orgId,
      userId: input.userId,
      action: "restore",
      entity: "account",
      entityId: input.accountId,
    }),
  ] as unknown as Parameters<typeof db.batch>[0]);
}

/** Archived books, for the list that offers them back. */
export async function getArchivedBooks(orgId: string) {
  return db
    .select({ account: schema.accounts, school: schema.schools })
    .from(schema.accounts)
    .innerJoin(schema.schools, eq(schema.accounts.schoolId, schema.schools.id))
    .where(and(eq(schema.schools.orgId, orgId), isNotNull(schema.accounts.archivedAt)))
    .orderBy(schema.schools.name);
}

/** Whether this org has already been given its one free school. */
async function freeAllowanceUsed(orgId: string) {
  const [row] = await db
    .select({ id: schema.subscriptions.id })
    .from(schema.subscriptions)
    .where(and(
      eq(schema.subscriptions.orgId, orgId),
      eq(schema.subscriptions.isFree, true),
    ));
  return Boolean(row);
}

/**
 * The gate in front of every book: the free allowance, then the subscription.
 * Finds this level and year's subscription, or grants the free one, and binds
 * it to the school. A bound subscription is refused to any other school, and
 * the binding outlives the books: archiving or emptying does not release it.
 */
async function claimEntitlement(input: {
  orgId: string;
  level: SchoolLevel;
  fyLabel: string;
  schoolId: string;
}) {
  const [[existing], used, [org]] = await Promise.all([
    db
      .select()
      .from(schema.subscriptions)
      .where(and(
        eq(schema.subscriptions.orgId, input.orgId),
        eq(schema.subscriptions.level, input.level),
        eq(schema.subscriptions.fyLabel, input.fyLabel),
      )),
    freeAllowanceUsed(input.orgId),
    db
      .select({ approvedAt: schema.orgs.approvedAt })
      .from(schema.orgs)
      .where(eq(schema.orgs.id, input.orgId)),
  ]);

  const decision = bookEntitlement({
    subscription: existing,
    freeAllowanceUsed: used,
    orgApproved: Boolean(org?.approvedAt),
    level: input.level,
    fyLabel: input.fyLabel,
    schoolId: input.schoolId,
  });
  if (!decision.allowed) throw new Error(decision.reason);
  if (decision.bindTo === null) return;

  if (existing) {
    await db
      .update(schema.subscriptions)
      .set({ schoolId: decision.bindTo, boundAt: new Date() })
      .where(eq(schema.subscriptions.id, existing.id));
    return;
  }

  try {
    await db.insert(schema.subscriptions).values({
      orgId: input.orgId,
      level: input.level,
      fyLabel: input.fyLabel,
      schoolId: decision.bindTo,
      boundAt: new Date(),
      isFree: decision.grantFree,
    });
  } catch (err) {
    // The read above can be stale under two requests racing for the same
    // free grant; subscriptions_one_free_per_org is what actually stops the
    // second one, so a unique violation here means the allowance is spent,
    // not a server fault.
    if (decision.grantFree && String(err).includes("subscriptions_one_free_per_org")) {
      throw new Error(needsSubscriptionMessage(input.level, input.fyLabel));
    }
    throw err;
  }
}

/**
 * Renames the school behind a book. Since the name is the school's identity,
 * this is refused once anything has been posted: renaming a school whose
 * subscription is bound would otherwise carry that subscription to a different
 * school, which is the hole a name-based identity opens. Correcting a typo
 * before the first entry is free.
 */
export async function saveSchool(schoolId: string, name: string) {
  const nameKey = schoolNameKey(name);
  if (!nameKey) throw new Error("Enter the name of the school.");

  const [current] = await db
    .select()
    .from(schema.schools)
    .where(eq(schema.schools.id, schoolId));
  if (!current) throw new Error("School not found.");
  if (current.nameKey === nameKey) {
    // Only the spelling shown has changed, not which school this is.
    await db.update(schema.schools).set({ name: name.trim() })
      .where(eq(schema.schools.id, schoolId));
    return;
  }

  const [{ count } = { count: 0 }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.transactions)
    .innerJoin(schema.periods, eq(schema.transactions.periodId, schema.periods.id))
    .innerJoin(schema.financialYears, eq(schema.periods.financialYearId, schema.financialYears.id))
    .innerJoin(schema.accounts, eq(schema.financialYears.accountId, schema.accounts.id))
    .where(eq(schema.accounts.schoolId, schoolId));

  if (count > 0)
    throw new Error(
      `This school's books already hold ${count} entr${count === 1 ? "y" : "ies"}, so its name is `
      + "fixed. The name is how the school is recognised and how its subscription is held, so it "
      + "cannot move to a different school once the books are in use.",
    );

  await db
    .update(schema.schools)
    .set({ name: name.trim(), nameKey })
    .where(eq(schema.schools.id, schoolId));
}

/** What an org may already open, for the notice above the new-book form. */
export async function orgEntitlements(orgId: string) {
  const subs = await db
    .select({
      level: schema.subscriptions.level,
      fyLabel: schema.subscriptions.fyLabel,
      isFree: schema.subscriptions.isFree,
      paidAt: schema.subscriptions.paidAt,
    })
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.orgId, orgId));

  const [org] = await db
    .select({ approvedAt: schema.orgs.approvedAt })
    .from(schema.orgs)
    .where(eq(schema.orgs.id, orgId));

  return {
    freeUsed: subs.some((s) => s.isFree),
    covered: subs,
    approved: Boolean(org?.approvedAt),
  };
}

/**
 * Where the school is. Kept apart from saveSchool because the name carries the
 * subscription and freezes once entries are posted, while the location carries
 * nothing and stays correctable — a school that was filed under the wrong
 * sub-county should not need an empty book to fix it.
 */
export async function saveSchoolLocation(
  schoolId: string,
  county: string | null,
  subCounty: string | null,
) {
  await db
    .update(schema.schools)
    .set({ county, subCounty })
    .where(eq(schema.schools.id, schoolId));
}

/** The year after a label: "2024/25" -> "2025/26". */
export const nextFinancialYear = (label: string) => {
  const start = Number(label.slice(0, 4)) + 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
};

/** Next year's book of the same account at the same school, if one is open. */
export const nextYearBook = (schoolId: string, accountType: string, fyLabel: string) => yearBook(schoolId, accountType, nextFinancialYear(fyLabel));

/** The book of the same account at the same school for another year, if one is open. */
export async function yearBook(schoolId: string, accountType: string, label: string | null) {
  if (!label) return null;
  const [book] = await db
    .select({ accountId: schema.accounts.id })
    .from(schema.accounts)
    .innerJoin(schema.financialYears, eq(schema.financialYears.accountId, schema.accounts.id))
    .where(and(
      eq(schema.accounts.schoolId, schoolId),
      eq(schema.accounts.type, accountType),
      isNull(schema.accounts.archivedAt),
      eq(schema.financialYears.label, label),
    ));
  return book?.accountId ?? null;
}
