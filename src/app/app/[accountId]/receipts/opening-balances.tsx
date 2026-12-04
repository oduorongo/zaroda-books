"use client";

import Link from "next/link";
import { useActionState } from "react";
import { formatKes, previousFinancialYear } from "@/domain";
import { saveOpeningBalancesAction } from "./actions";

export function OpeningBalances({
  accountId, fyLabel, openingCash, openingBank, follows, nextYear,
}: {
  accountId: string;
  fyLabel: string;
  openingCash: string;
  openingBank: string;
  /** Last year's book is in the system: these figures come from it rather than being typed. */
  follows?: { label: string; final: boolean; href: string | null; difference: number } | null;
  /** Next year's book: where it is, or how to start it (while this year is still open too). */
  nextYear?: { label: string; exists: boolean; href: string } | null;
}) {
  const [message, action, pending] = useActionState(saveOpeningBalancesAction, null);
  const previous = previousFinancialYear(fyLabel);

  const next = nextYear && (
    <p className="no-print" style={{ margin: "1rem 0 0" }}>
      {nextYear.exists
        ? <Link href={nextYear.href}>Go to the FY {nextYear.label} book →</Link>
        : <Link href={nextYear.href}>Start FY {nextYear.label} →</Link>}
      {!nextYear.exists && (
        <span className="note" style={{ display: "block", marginTop: ".3rem" }}>
          You can start next year now and keep working on this one: its opening cash and bank follow this book until June is closed.
        </span>
      )}
    </p>
  );

  if (follows) {
    return (
      <div className="card" style={{ marginBottom: "1.6rem" }}>
        <div className="eyebrow">Opening balances brought forward from FY {follows.label}</div>
        <div className="field-row" style={{ marginTop: ".8rem" }}>
          <p style={{ margin: 0 }}>Cash in hand <strong className="mono">{openingCash || "0"}</strong></p>
          <p style={{ margin: 0 }}>Balance at bank <strong className="mono">{openingBank || "0"}</strong></p>
        </div>
        <p className="note" style={{ marginTop: ".8rem" }}>
          {follows.final
            ? `FY ${follows.label}'s closing cash and bank, from its closed June.`
            : `FY ${follows.label}'s cash and bank as that book stands now. It is still open: these change by themselves when you edit it, until its June is closed.`}{" "}
          {follows.href && <Link href={follows.href}>Open the FY {follows.label} book →</Link>}
        </p>
        {follows.difference !== 0 && (
          <p className="error" style={{ marginTop: ".6rem" }}>
            FY {follows.label} now closes {formatKes(Math.abs(follows.difference))} {follows.difference > 0 ? "higher" : "lower"} than
            this book opened with. A month of this book is closed, so its opening stays as it was: reopen it to bring the new figures in.
          </p>
        )}
        {next}
      </div>
    );
  }

  return (
    <form action={action} className="card" style={{ marginBottom: "1.6rem" }}>
      <input type="hidden" name="accountId" value={accountId} />
      {/* The year the money came FROM, not the one it is being carried into.
          Naming the current year read as though these were this year's closing
          figures. */}
      <div className="eyebrow">
        {previous
          ? `Opening balances brought forward from FY ${previous}`
          : `Opening balances brought forward into FY ${fyLabel}`}
      </div>
      <p className="note" style={{ margin: ".35rem 0 0" }}>
        {previous
          ? `The closing cash and bank shown on FY ${previous}'s balance sheet — entered once, `
            + "when this book is first set up, not on every receipt."
          : "The closing cash and bank shown on last year's balance sheet — entered once, when this "
            + "book is first set up, not on every receipt."}
      </p>

      <div className="field-row" style={{ marginTop: "1rem" }}>
        <label className="field">
          Cash in hand{previous ? ` — FY ${previous} closing` : " — last year's closing"}
          <input name="openingCash" className="mono" inputMode="decimal"
            defaultValue={openingCash} placeholder="0" />
        </label>
        <label className="field">
          Balance at bank{previous ? ` — FY ${previous} closing` : " — last year's closing"}
          <input name="openingBank" className="mono" inputMode="decimal"
            defaultValue={openingBank} placeholder="0" />
        </label>
        <button type="submit" className="btn btn-quiet" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>

      <p className="note" style={{ marginTop: "1rem" }}>
        This is not a receipt and is charged to no vote head: it opens the cash book, and stands
        as the balance brought down on the trial balance all year. Changing it moves every book.
        {message && <strong style={{ color: "var(--gold)", marginLeft: ".5rem" }}>{message}</strong>}
      </p>
      {next}
    </form>
  );
}
