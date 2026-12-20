"use client";

import { formatDate } from "@/domain";
import { useEffect, useState } from "react";
import type { SchoolLevel } from "@/domain";
import { drawBadge, drawLevelBand, drawLevelRule, drawPoweredBy } from "./pdf-marks";

type Cell = string | number;
interface Section {
  heading?: string;
  columns?: string[];
  rows: Cell[][];
  total?: Cell[];
  note?: string;
  signatures?: boolean;
}
interface ReportDoc {
  title: string;
  school: string;
  level?: SchoolLevel;
  account: string;
  fyLabel: string;
  period: string;
  landscape: boolean;
  filename: string;
  sections: Section[];
  badge?: { label: string; value: string };
  part?: string;
  contents?: string[];
}

const INK = [16, 34, 63] as const;
const MUTED = [93, 102, 115] as const;

/** A figure column, so money lines up on the decimal point as in the books. */
const isFigure = (v: Cell) => typeof v === "number" || /^-?[\d,]+\.\d{2}$|^\d+%$/.test(String(v));

/** The same report link for another month, asking for the JSON the PDF is drawn from. */
const jsonFor = (href: string, month?: string) => {
  const url = new URL(href, window.location.origin);
  if (month) url.searchParams.set("month", month);
  url.searchParams.set("format", "json");
  return url.toString();
};

/** One PDF, one report each month given (or just the one asked for), each starting on a new page. A link may answer with several documents (the voucher book). */
export function PdfButton({ href, landscape, months, label = "Download PDF", filename, disabled, onDone, className = "btn btn-quiet" }: {
  href: string; landscape?: boolean; months?: string[]; label?: string; filename?: string; disabled?: boolean; className?: string;
  /** Called once the file has been saved. */
  onDone?: () => unknown;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [empty, setEmpty] = useState(false);
  useEffect(() => setEmpty(false), [href]);

  async function download() {
    setBusy(true);
    setFailed(false);
    setEmpty(false);
    try {
      const docs: ReportDoc[] = (await Promise.all((months?.length ? months : [undefined]).map(async (m) => {
        const res = await fetch(jsonFor(href, m));
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<ReportDoc | ReportDoc[]>;
      }))).flat();
      if (!docs.length) return setEmpty(true);

      // Loaded only when the button is pressed, so the library never sits in
      // the first load of a page that is mostly read, not printed.
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);

      const orientationOf = (doc: ReportDoc) => ((landscape ?? doc.landscape) ? "landscape" : "portrait");
      const pdf = new jsPDF({ orientation: orientationOf(docs[0]), unit: "mm", format: "a4" });
      const margin = 12;
      const starts: number[] = [];
      let contentsAt: { doc: ReportDoc; page: number; y: number } | undefined;

      const drawSections = (doc: ReportDoc, sections: Section[], from: number) => {
        const width = pdf.internal.pageSize.getWidth();
        let y = from;
        for (const section of sections) {
          if (section.heading) {
            pdf.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...INK);
            pdf.text(section.heading, margin, y);
            y += 4;
          }

          const body = section.total ? [...section.rows, section.total] : section.rows;
          const sample = section.rows[0] ?? section.columns ?? [];
          const columnStyles: Record<number, { halign: "right" }> = {};
          sample.forEach((_, i) => {
            if (section.rows.some((r) => isFigure(r[i]))) columnStyles[i] = { halign: "right" };
          });

          autoTable(pdf, {
            startY: y,
            margin: { left: margin, right: margin },
            head: section.columns ? [section.columns] : undefined,
            body: body.map((r) => r.map((c) => String(c ?? ""))),
            styles: { fontSize: 7.5, cellPadding: 1.4, textColor: [0, 0, 0], lineColor: [224, 220, 208], lineWidth: 0.1 },
            headStyles: { fillColor: [245, 242, 232], textColor: [...INK], fontStyle: "bold", halign: "left" },
            columnStyles,
            bodyStyles: section.signatures ? { minCellHeight: 12, valign: "middle" } : undefined,
            // The closing rule under the totals, as the workbooks draw it.
            didParseCell: (d) => {
              if (section.total && d.section === "body" && d.row.index === body.length - 1) {
                d.cell.styles.fontStyle = "bold";
                d.cell.styles.lineWidth = { top: 0.4, bottom: 0.4, left: 0, right: 0 };
              }
            },
          });

          y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

          if (section.note) {
            pdf.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...MUTED);
            const lines = pdf.splitTextToSize(section.note, width - margin * 2);
            pdf.text(lines, margin, y);
            y += lines.length * 3.6 + 5;
          }
        }
      };

      docs.forEach((doc, i) => {
        // Each document keeps its own shape: a wide cash book and an upright voucher in the same file.
        if (i) pdf.addPage("a4", orientationOf(doc));
        starts.push(pdf.getNumberOfPages());
        const width = pdf.internal.pageSize.getWidth();

        const top = doc.level ? 10 + drawLevelBand(pdf, doc.level, width / 2, 8) : 10;
        pdf.setFont("helvetica", "bold").setFontSize(14).setTextColor(...INK);
        pdf.text(doc.school, width / 2, top + 6, { align: "center" });
        pdf.setFont("helvetica", "normal").setFontSize(11);
        pdf.text(doc.title, width / 2, top + 12, { align: "center" });
        pdf.setFontSize(8.5).setTextColor(...MUTED);
        pdf.text(`${doc.account} account · FY ${doc.fyLabel} · ${doc.period}`, width / 2, top + 17, { align: "center" });
        if (doc.badge) drawBadge(pdf, doc.level, doc.badge, width - margin, top - 2);
        if (doc.level) drawLevelRule(pdf, doc.level, margin, width - margin, top + 20);
        else pdf.setDrawColor(...INK).setLineWidth(0.4).line(margin, top + 20, width - margin, top + 20);

        // The contents page waits until every part is laid out and its page numbers are known.
        if (doc.contents) contentsAt = { doc, page: pdf.getNumberOfPages(), y: top + 28 };
        else drawSections(doc, doc.sections, top + 28);
      });

      if (contentsAt) {
        const { doc, page, y } = contentsAt;
        const total = pdf.getNumberOfPages();
        const pagesOf = (part: string) => {
          const first = docs.findIndex((d) => d.part === part);
          if (first < 0) return "—";
          let last = first;
          while (docs[last + 1]?.part === part) last += 1;
          const from = starts[first];
          const to = last + 1 < docs.length ? starts[last + 1] - 1 : total;
          return from === to ? String(from) : `${from}–${to}`;
        };
        const [first, ...rest] = doc.sections;
        pdf.setPage(page);
        drawSections(doc, [{ ...first, rows: first.rows.map((r, i) => [...r.slice(0, -1), pagesOf(doc.contents![i])]) }, ...rest], y);
      }

      const printed = formatDate(new Date());
      const pages = pdf.getNumberOfPages();
      for (let p = 1; p <= pages; p += 1) {
        pdf.setPage(p);
        pdf.setFont("helvetica", "normal").setFontSize(7).setTextColor(...MUTED);
        pdf.text(
          `Printed ${printed} · ZARODA BOOKS · page ${p} of ${pages}`,
          pdf.internal.pageSize.getWidth() - margin,
          pdf.internal.pageSize.getHeight() - 7,
          { align: "right" },
        );
      }
      drawPoweredBy(pdf);

      pdf.save(filename ? `${filename}.pdf` : `${docs.length > 1 && !docs[0].contents ? docs[0].filename.replace(/-d{4}-d{2}$/, "") + "-months-with-entries" : docs[0].filename}.pdf`);
      await onDone?.();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={className} onClick={download} disabled={busy || disabled}>
      {busy ? "Preparing…" : failed ? "Failed — try again" : empty ? "Nothing to download" : label}
    </button>
  );
}
