import { buildTrialBalance, formatKes } from "@/domain";
import { loadBook } from "@/server/book-context";
import { getTxns, upTo } from "@/server/queries";
import { getReportPeriod, monthKey, monthName } from "@/server/periods";
import { BookTabs } from "../book-tabs";
import { MonthPicker } from "../month-picker";
import { ReportShell } from "../report-shell";
import { entryMonths } from "@/server/queries";

export default async function Page({ params, searchParams }: {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { accountId } = await params;
  const { month: asked } = await searchParams;
  const { heads, fy, school, account } = await loadBook(accountId);
  const txns = await getTxns(fy.id);
  const { period, periods } = await getReportPeriod(fy.id, txns, asked);
  const posted = new Set(txns.map((t) => t.date.slice(0, 7)));
  const tb = buildTrialBalance(
    monthName(period.month),
    { cash: fy.openingCash, bank: fy.openingBank },
    upTo(txns, monthKey(period.month)),
    heads,
  );

  const headsBalance = tb.lines.reduce((a, l) => a + l.cr - l.dr, 0);

  return (
    <ReportShell
      title={`Trial balance as at ${tb.asAt}`}
      sub={<>{school.name} &mdash; {account.name} account</>}
      school={school.name} level={school.level} account={account.name} fyLabel={fy.label}
      period={`As at ${tb.asAt}`}
      entryMonths={entryMonths(txns)}
      csvHref={`/app/${accountId}/trial-balance/export?month=${monthKey(period.month)}`}
    >
      <BookTabs accountId={accountId} active="trial-balance" />
      <MonthPicker accountId={accountId} report="trial-balance" periods={periods} active={monthKey(period.month)} posted={posted} />
      <table>
        <thead>
          <tr><th>Details</th><th>L.F.</th><th className="n">Dr</th><th className="n">Cr</th><th className="n">Balance</th><th className="n">Used</th></tr>
        </thead>
        <tbody>
          <tr className="carry"><td>Balance brought down &mdash; cash</td><td /><td className="n" /><td className="n">{formatKes(tb.openingCash)}</td><td className="n" /><td className="n" /></tr>
          <tr className="carry"><td>Balance brought down &mdash; bank</td><td /><td className="n" /><td className="n">{formatKes(tb.openingBank)}</td><td className="n" /><td className="n" /></tr>
          {tb.lines.map((l) => (
            <tr key={l.code}>
              <td>{l.name}</td>
              <td>{l.folio}</td>
              <td className="n">{formatKes(l.dr)}</td>
              <td className="n">{formatKes(l.cr)}</td>
              <td className="n">{formatKes(l.cr - l.dr)}</td>
              <td className="n" style={{ color: "var(--muted)" }}>
                {l.cr ? `${Math.round((l.dr / l.cr) * 100)}%` : "—"}
              </td>
            </tr>
          ))}
          <tr className="carry"><td>Balance carried down &mdash; cash</td><td /><td className="n">{formatKes(tb.closingCash)}</td><td className="n" /><td className="n" /><td className="n" /></tr>
          <tr className="carry"><td>Balance carried down &mdash; bank</td><td /><td className="n">{formatKes(tb.closingBank)}</td><td className="n" /><td className="n" /><td className="n" /></tr>
          <tr className="total">
            <td>Total</td>
            <td />
            <td className="n">{formatKes(tb.totalDr)}</td>
            <td className="n">{formatKes(tb.totalCr)}</td>
            <td className="n">{formatKes(headsBalance)}</td>
            <td />
          </tr>
        </tbody>
      </table>
      <p className={`verdict ${tb.balanced ? "ok" : "off"}`}>
        {tb.balanced
          ? period.status === "closed"
            ? "The book balances. This month is closed."
            : "The book balances. This month can be closed."
          : `Out by ${formatKes(tb.difference)}. Find the entry before closing.`}
      </p>
    </ReportShell>
  );
}
