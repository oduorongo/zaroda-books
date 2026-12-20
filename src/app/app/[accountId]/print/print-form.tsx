"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PRINT_PARTS, PRINT_PART_LABEL, formatDateTime, newSincePrinted, type MonthPrintState, type PrintPart } from "@/domain";
import { PdfButton } from "../pdf-button";
import { markPrinted } from "./actions";

const CHIP: Record<MonthPrintState["state"], [string, string]> = {
  printed: ["step-done", "Printed"],
  changed: ["step-alarm", "Changed since printed"],
  never: ["step-todo", "Not printed"],
};

export function PrintForm({ accountId, months, withEntries, states, capitation, labels }: {
  accountId: string; months: string[]; withEntries: string[]; states: MonthPrintState[]; capitation: boolean;
  labels: Record<string, string>;
}) {
  const router = useRouter();
  const fresh = newSincePrinted(states, withEntries);
  const [parts, setParts] = useState<PrintPart[]>(PRINT_PARTS.filter((p) => p !== "acknowledgements" || capitation));
  const [chosen, setChosen] = useState<string[]>(fresh.length ? fresh : withEntries);
  const [recorded, setRecorded] = useState<string | null>(null);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const picked = months.filter((m) => chosen.includes(m));
  const again = states.filter((s) => s.state === "printed" && picked.includes(s.month));
  const href = `/app/${accountId}/print/export?${new URLSearchParams({ months: picked.join(","), parts: parts.join(",") })}`;

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>1. Which months</h2>
      <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", marginBottom: ".8rem" }}>
        <button type="button" className="btn btn-quiet" onClick={() => setChosen(fresh)} disabled={!fresh.length}>
          New since last print ({fresh.length})
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => setChosen(withEntries)}>Whole year so far</button>
        <button type="button" className="btn btn-quiet" onClick={() => setChosen([])}>Clear</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(15rem, 1fr))", gap: ".4rem" }}>
        {states.map((s) => {
          const [cls, text] = CHIP[s.state];
          const empty = !withEntries.includes(s.month);
          return (
            <label key={s.month} style={{ display: "flex", alignItems: "center", gap: ".5rem", padding: ".35rem .2rem" }}>
              <input type="checkbox" checked={chosen.includes(s.month)} onChange={() => setChosen(toggle(chosen, s.month))} />
              <span style={{ minWidth: "7.5rem" }}>{labels[s.month]}</span>
              {empty && s.state === "never"
                ? <span className="note">No entries</span>
                : <span className={`step-chip ${cls}`} title={s.printedAt ? `Printed ${formatDateTime(s.printedAt)}` : undefined}>{text}</span>}
            </label>
          );
        })}
      </div>

      <h2>2. Which parts</h2>
      <div style={{ display: "grid", gap: ".3rem" }}>
        {PRINT_PARTS.filter((p) => p !== "acknowledgements" || capitation).map((p) => (
          <label key={p} style={{ display: "flex", alignItems: "center", gap: ".5rem" }}>
            <input type="checkbox" checked={parts.includes(p)} onChange={() => setParts(toggle(parts, p))} />
            {PRINT_PART_LABEL[p]}
          </label>
        ))}
      </div>
      <p className="note">
        Cash book and trial balance print one for each month ticked. Ledger, cash flow and bank reconciliation print
        once, as at the last month ticked. Vouchers print from the first number to the last, so the printer stacks them with the
        first at the bottom and the last on top.
      </p>

      <h2>3. Download and print</h2>
      {again.length > 0 && (
        <p style={{ color: "var(--alarm)" }}>
          Already printed and unchanged: {again.map((s) => labels[s.month]).join(", ")}. Untick {again.length === 1 ? "it" : "them"} unless you need a second copy.
        </p>
      )}
      <div style={{ display: "flex", gap: ".8rem", alignItems: "center", flexWrap: "wrap" }}>
        <PdfButton
          href={href}
          className="btn btn-primary"
          label={picked.length ? `Download the books — one PDF, ${picked.length} month${picked.length === 1 ? "" : "s"}` : "Tick at least one month"}
          disabled={!picked.length || !parts.length}
          onDone={async () => {
            try {
              await markPrinted(accountId, picked, parts);
              setRecorded(`Recorded as printed: ${picked.map((m) => labels[m]).join(", ")}.`);
              router.refresh();
            } catch {
              setRecorded("The PDF is ready, but the print could not be recorded.");
            }
          }}
        />
        {recorded && <span className="note">{recorded}</span>}
      </div>
    </div>
  );
}
