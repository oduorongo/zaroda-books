import { describe, expect, it } from "vitest";
import { monthFingerprints, monthPrintStates, newSincePrinted, type PrintRun } from "../print-runs";
import type { Txn } from "../types";

const opening = { cash: 0, bank: 100000 };
const months = ["2025-07", "2025-08", "2025-09"];
const pay = (id: string, date: string, bank: number, vrNo = id): Txn => ({
  id, date, kind: "payment", particulars: "Supplier", vrNo, cash: 0, bank,
  allocations: [{ voteHeadCode: "STN", amount: bank }],
});
const txns = [pay("1", "2025-07-10", 1000), pay("2", "2025-08-12", 2000), pay("3", "2025-09-03", 500)];

describe("month fingerprints", () => {
  it("are the same for the same entries, whatever their order", () => {
    expect(monthFingerprints(opening, [...txns].reverse(), months)).toEqual(monthFingerprints(opening, txns, months));
  });

  // A printed page holds the month's entries and the balances brought down into it.
  it("change for the amended month and every month after it, not before", () => {
    const before = monthFingerprints(opening, txns, months);
    const after = monthFingerprints(opening, [txns[0], pay("2", "2025-08-12", 2500), txns[2]], months);
    expect(after["2025-07"]).toBe(before["2025-07"]);
    expect(after["2025-08"]).not.toBe(before["2025-08"]);
    expect(after["2025-09"]).not.toBe(before["2025-09"]);
  });

  it("change when an entry moves to another vote head", () => {
    const before = monthFingerprints(opening, txns, months);
    const moved: Txn = { ...pay("1", "2025-07-10", 1000), allocations: [{ voteHeadCode: "ASS", amount: 1000 }] } as Txn;
    expect(monthFingerprints(opening, [moved, txns[1], txns[2]], months)["2025-07"]).not.toBe(before["2025-07"]);
  });

  it("change when a voucher is renumbered", () => {
    const before = monthFingerprints(opening, txns, months);
    const after = monthFingerprints(opening, [pay("1", "2025-07-10", 1000, "9"), txns[1], txns[2]], months);
    expect(after["2025-07"]).not.toBe(before["2025-07"]);
  });
});

describe("what has been printed", () => {
  const now = monthFingerprints(opening, txns, months);
  const runs: PrintRun[] = [
    { printedAt: "2025-09-01T10:00:00Z", months: ["2025-07"], fingerprints: { "2025-07": now["2025-07"] } },
    { printedAt: "2025-09-05T10:00:00Z", months: ["2025-08"], fingerprints: { "2025-08": "stale" } },
  ];

  it("marks each month never printed, printed, or changed since printed", () => {
    expect(monthPrintStates(months, now, runs)).toEqual([
      { month: "2025-07", state: "printed", printedAt: "2025-09-01T10:00:00Z" },
      { month: "2025-08", state: "changed", printedAt: "2025-09-05T10:00:00Z" },
      { month: "2025-09", state: "never" },
    ]);
  });

  it("judges a month by its latest print", () => {
    const again = [...runs, { printedAt: "2025-09-09T10:00:00Z", months: ["2025-08"], fingerprints: { "2025-08": now["2025-08"] } }];
    expect(monthPrintStates(["2025-08"], now, again)).toEqual([
      { month: "2025-08", state: "printed", printedAt: "2025-09-09T10:00:00Z" },
    ]);
  });

  it("offers only the months with entries that are new or changed", () => {
    expect(newSincePrinted(monthPrintStates(months, now, runs), ["2025-07", "2025-08"])).toEqual(["2025-08"]);
  });
});
