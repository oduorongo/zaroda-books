import { PRINT_PART_LABEL, formatDateTime } from "@/domain";
import { printPage } from "@/server/print-runs";
import { PrintForm } from "./print-form";

/**
 * The whole set of books as one PDF, with a record of what has been printed, so nothing is printed twice and a
 * month amended after printing is caught.
 */
export default async function PrintPage({ params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const { book, months, withEntries, states, runs, capitation, labels } = await printPage(accountId);
  const { school, account, fy } = book;

  return (
    <>
      <h1>Print the books</h1>
      <p className="sub">{school.name} — {account.name}, FY {fy.label}. Tick what to print, then download one PDF and print it once.</p>

      <PrintForm
        accountId={accountId}
        months={months}
        withEntries={withEntries}
        states={states}
        capitation={capitation}
        labels={labels}
      />

      <div className="card" style={{ marginTop: "1.5rem" }}>
        <h2 style={{ marginTop: 0 }}>Printed before</h2>
        {runs.length === 0 ? <p className="note" style={{ margin: 0 }}>Nothing has been printed from this page yet.</p> : (
          <ul style={{ margin: 0, paddingLeft: "1.1rem", lineHeight: 1.7 }}>
            {runs.map((r) => (
              <li key={r.id}>
                <strong>{formatDateTime(r.printedAt)}</strong> by {r.by}: {r.months.map((m) => labels[m] ?? m).join(", ")}
                <div className="note">{r.parts.map((p) => PRINT_PART_LABEL[p] ?? p).join(" · ")}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
