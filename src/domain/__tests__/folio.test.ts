import { expect, test } from "vitest";
import { buildLedger, buildTrialBalance } from "@/domain";
import type { VoteHead } from "@/domain";

// Each vote head's ledger account sits on its own folio, numbered by the head's place in the chart, so the cash
// book and trial balance can refer to it as the paper books do.
const heads: VoteHead[] = [
  { code: "EXB", name: "Exercise books", order: 1 },
  { code: "STN", name: "Stationery", order: 2 },
  { code: "BCH", name: "Bank charges", order: 7 },
];

test("the ledger gives each vote head its folio", () => {
  expect(buildLedger([], heads).map((l) => l.folio)).toEqual([1, 2, 7]);
});

test("the trial balance carries the ledger folio of each vote head", () => {
  const tb = buildTrialBalance("2025-07-31", { cash: 0, bank: 0 }, [], heads);
  expect(tb.lines.map((l) => [l.code, l.folio])).toEqual([["EXB", 1], ["STN", 2], ["BCH", 7]]);
});
