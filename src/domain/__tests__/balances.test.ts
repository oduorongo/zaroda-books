import { describe, expect, it } from "vitest";
import { balancesAfter, balancesAsAt, bankShortAfter, cashAvailableAsAt, moneyMoves } from "../balances";
import { toCents } from "../money";
import type { Txn } from "../types";

const opening = { cash: toCents(100), bank: toCents(900) };

const receipt: Txn = {
  id: "r", date: "2025-10-03", kind: "receipt", particulars: "capitation",
  cash: toCents(50), bank: toCents(400),
  allocations: [{ voteHeadCode: "EXB", amount: toCents(450) }],
};
const payment: Txn = {
  id: "p", date: "2025-10-09", kind: "payment", particulars: "supplier",
  cash: toCents(20), bank: toCents(300),
  allocations: [{ voteHeadCode: "EXB", amount: toCents(320) }],
};

describe("balancesAfter", () => {
  it("returns the opening balances when nothing has moved", () => {
    expect(balancesAfter(opening, [])).toEqual(opening);
  });

  it("adds receipts and subtracts payments on each side", () => {
    expect(balancesAfter(opening, [receipt, payment])).toEqual({
      cash: toCents(100 + 50 - 20),
      bank: toCents(900 + 400 - 300),
    });
  });

  it("moves cash to bank on a banking contra", () => {
    const contra: Txn = {
      id: "c", date: "2025-10-04", kind: "contra", particulars: "banking",
      from: "cash", to: "bank", amount: toCents(60),
    };
    expect(balancesAfter(opening, [contra])).toEqual({
      cash: toCents(40), bank: toCents(960),
    });
  });

  it("moves bank to cash on a withdrawal contra", () => {
    const contra: Txn = {
      id: "c", date: "2025-10-04", kind: "contra", particulars: "cash drawn",
      from: "bank", to: "cash", amount: toCents(75),
    };
    expect(balancesAfter(opening, [contra])).toEqual({
      cash: toCents(175), bank: toCents(825),
    });
  });

  it("leaves the combined total untouched across a contra", () => {
    const contra: Txn = {
      id: "c", date: "2025-10-04", kind: "contra", particulars: "banking",
      from: "cash", to: "bank", amount: toCents(60),
    };
    const after = balancesAfter(opening, [contra]);
    expect(after.cash + after.bank).toBe(opening.cash + opening.bank);
  });

  it("does not mutate the opening balances it was given", () => {
    const start = { cash: toCents(100), bank: toCents(900) };
    balancesAfter(start, [receipt, payment]);
    expect(start).toEqual({ cash: toCents(100), bank: toCents(900) });
  });
});

describe("cashAvailableAsAt", () => {
  const bankWithdrawal: Txn = {
    id: "w", date: "2025-10-05", kind: "contra", particulars: "cash drawn",
    from: "bank", to: "cash", amount: toCents(200),
  };

  it("counts only what had happened by that date, like voteBalancesAsAt", () => {
    // The payment on the 9th is judged against the day, not the year: the
    // receipt on the 3rd counts, the withdrawal on the 5th counts, but
    // nothing after the 9th does.
    expect(cashAvailableAsAt(opening.cash, [receipt, bankWithdrawal, payment], "2025-10-09"))
      .toBe(toCents(100 + 50 + 200 - 20));
  });

  it("excludes entries that fall after the date", () => {
    expect(cashAvailableAsAt(opening.cash, [receipt, bankWithdrawal, payment], "2025-10-04"))
      .toBe(toCents(100 + 50));
  });

  it("includes an entry on the day itself", () => {
    expect(cashAvailableAsAt(opening.cash, [receipt], "2025-10-03")).toBe(toCents(150));
  });

  it("excludes a transaction by id, so amending it does not count it twice", () => {
    expect(cashAvailableAsAt(opening.cash, [receipt, payment], "2025-10-09", "payment-excl", ))
      .toBe(toCents(100 + 50 - 20));
    expect(cashAvailableAsAt(opening.cash, [receipt, payment], "2025-10-09", "p"))
      .toBe(toCents(100 + 50));
  });

  it("is nil beyond opening for a date before anything happened", () => {
    expect(cashAvailableAsAt(opening.cash, [receipt], "2025-10-01")).toBe(opening.cash);
  });
});

describe("balancesAsAt", () => {
  const draw: Txn = {
    id: "c", date: "2025-10-05", kind: "contra", particulars: "draw",
    from: "bank", to: "cash", amount: toCents(70),
  };
  const txns = [receipt, draw, payment];

  // The forms show balances from the moves; the server refuses from the
  // transactions. The two must never disagree on any date.
  it("agrees with the transactions on cash and bank on every date", () => {
    for (const d of ["2025-10-01", "2025-10-03", "2025-10-05", "2025-10-09", "2025-10-31"]) {
      const upTo = txns.filter((t) => t.date <= d);
      expect(balancesAsAt(opening, moneyMoves(txns), d)).toEqual(balancesAfter(opening, upTo));
      expect(balancesAsAt(opening, moneyMoves(txns), d).cash).toBe(cashAvailableAsAt(opening.cash, txns, d));
    }
  });

  it("counts a bank entry on the day itself and none after", () => {
    expect(balancesAsAt(opening, moneyMoves(txns), "2025-10-05").bank).toBe(toCents(900 + 400 - 70));
  });

  it("is the opening balances before a date is chosen", () => {
    expect(balancesAsAt(opening, moneyMoves(txns), "")).toEqual(opening);
  });
});

describe("bankShortAfter", () => {
  const draw = (id: string, date: string, kes: number): Extract<Txn, { kind: "contra" }> => ({
    id, date, kind: "contra", particulars: "cash from bank", from: "bank", to: "cash", amount: toCents(kes),
  });
  const bank = toCents(900);

  it("passes while the bank covers every day", () => {
    expect(bankShortAfter(bank, [], [draw("a", "2025-10-01", 900)])).toBeNull();
  });

  it("names the day the bank first goes below nothing", () => {
    const before = [draw("a", "2025-10-01", 600)];
    expect(bankShortAfter(bank, before, [...before, draw("b", "2025-10-05", 400)])).toBe("2025-10-05");
  });

  it("judges a day by its closing figure, so banking later the same day covers a draw", () => {
    const banking: Txn = { ...draw("c", "2025-10-05", 500), from: "cash", to: "bank" };
    expect(bankShortAfter(bank, [], [draw("b", "2025-10-05", 1200), banking])).toBeNull();
  });

  it("catches a later day stranded when earlier money is taken away", () => {
    const deposit: Txn = { ...draw("d", "2025-10-01", 500), from: "cash", to: "bank" };
    const before = [deposit, draw("e", "2025-11-01", 1300)];
    expect(bankShortAfter(bank, before, [before[1]])).toBe("2025-11-01");
  });

  it("lets an already short book be corrected, but not made shorter", () => {
    const before = [draw("a", "2025-10-01", 1000)];
    expect(bankShortAfter(bank, before, [draw("a", "2025-10-01", 950)])).toBeNull();
    expect(bankShortAfter(bank, before, [draw("a", "2025-10-01", 1100)])).toBe("2025-10-01");
  });

  it("counts a payment's bank leg", () => {
    expect(bankShortAfter(toCents(200), [], [payment])).toBe("2025-10-09");
  });
});

describe("bankShortAfter with a changed opening", () => {
  const draw: Txn = { id: "a", date: "2025-10-01", kind: "contra", particulars: "cash from bank", from: "bank", to: "cash", amount: toCents(800) };
  it("refuses an opening lowered below what was later drawn", () => {
    expect(bankShortAfter(toCents(500), [draw], [draw], toCents(900))).toBe("2025-10-01");
  });
  it("allows an opening raised to cover it", () => {
    expect(bankShortAfter(toCents(800), [draw], [draw], toCents(500))).toBeNull();
  });
});
