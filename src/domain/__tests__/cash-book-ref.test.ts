import { expect, test } from "vitest";
import { buildCashBook, toCents } from "@/domain";
import type { Txn, VoteHead } from "@/domain";

const heads: VoteHead[] = [{ code: "STN", name: "Stationery", order: 1 }];
const pay = (vrNo: string, chequeNo?: string): Txn => ({
  id: vrNo, date: "2025-10-03", kind: "payment", particulars: "Supplier", vrNo, chequeNo,
  cash: 0, bank: toCents(100), allocations: [{ voteHeadCode: "STN", amount: toCents(100) }],
});

test("a payment's ref carries its cheque number after the voucher number", () => {
  const cb = buildCashBook({ cash: 0, bank: toCents(500) }, [pay("12", "004512"), pay("13")], heads);
  expect(cb.payments.map((r) => r.ref)).toEqual(["12 · Chq 004512", "13"]);
});

test("a withdrawal shows its cheque on the payment side only", () => {
  const withdrawal: Txn = {
    id: "w", date: "2025-10-04", kind: "contra", particulars: "withdrawal",
    from: "bank", to: "cash", amount: toCents(100), chequeNo: "004513",
  };
  const cb = buildCashBook({ cash: 0, bank: toCents(500) }, [withdrawal], heads);
  expect(cb.payments[0].ref).toBe("C · Chq 004513");
  expect(cb.receipts[0].ref).toBe("C");
});
