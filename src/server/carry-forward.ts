import "server-only";
import { db, schema } from "@/db";
import { and, eq, isNull } from "drizzle-orm";
import { balancesAfter, previousFinancialYear } from "@/domain";
import { getTxns } from "@/server/queries";

type Fy = typeof schema.financialYears.$inferSelect;

export async function hasClosedMonth(financialYearId: string) {
  const [closed] = await db
    .select({ id: schema.periods.id })
    .from(schema.periods)
    .where(and(eq(schema.periods.financialYearId, financialYearId), eq(schema.periods.status, "closed")));
  return !!closed;
}

/**
 * Last year's book of the same account, with what it carries into the next year: June's closing figures once June
 * is closed, otherwise its running cash and bank (opening plus everything posted so far), which change as it is edited.
 */
export async function lastYearCarry(schoolId: string, accountType: string, fyLabel: string) {
  const previous = previousFinancialYear(fyLabel);
  if (!previous) return null;
  const [book] = await db
    .select({ fy: schema.financialYears })
    .from(schema.accounts)
    .innerJoin(schema.financialYears, eq(schema.financialYears.accountId, schema.accounts.id))
    .where(and(
      eq(schema.accounts.schoolId, schoolId),
      eq(schema.accounts.type, accountType as typeof schema.accounts.$inferSelect.type),
      isNull(schema.accounts.archivedAt),
      eq(schema.financialYears.label, previous),
    ));
  if (!book) return null;

  const [june] = await db
    .select()
    .from(schema.periods)
    .where(and(eq(schema.periods.financialYearId, book.fy.id), eq(schema.periods.month, `${book.fy.endsOn.slice(0, 7)}-01`)));
  if (june?.status === "closed") return { label: previous, final: true, cash: june.closingCash ?? 0, bank: june.closingBank ?? 0 };

  const txns = await getTxns(book.fy.id);
  // An empty book (nothing posted, no opening) carries nothing: the balances are typed in as before.
  if (!txns.length && !book.fy.openingCash && !book.fy.openingBank) return null;
  const running = balancesAfter({ cash: book.fy.openingCash, bank: book.fy.openingBank }, txns);
  return { label: previous, final: false, cash: running.cash, bank: running.bank };
}

/**
 * Keeps a new year's opening cash and bank equal to what last year carries, so last year can still be edited while
 * this year is written up. It stops once this book closes a month: from then its opening is fixed, and a later
 * change to last year shows as a difference to put right.
 */
export async function followLastYear(fy: Fy, schoolId: string, accountType: string): Promise<Fy> {
  if (await hasClosedMonth(fy.id)) return fy;
  const carry = await lastYearCarry(schoolId, accountType, fy.label);
  if (!carry || (carry.cash === fy.openingCash && carry.bank === fy.openingBank)) return fy;
  await db
    .update(schema.financialYears)
    .set({ openingCash: carry.cash, openingBank: carry.bank })
    .where(eq(schema.financialYears.id, fy.id));
  return { ...fy, openingCash: carry.cash, openingBank: carry.bank };
}
