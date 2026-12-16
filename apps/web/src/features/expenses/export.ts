/**
 * ⬇ Export what you're looking at — as a colourful PDF statement or a real Excel file.
 * Built ON THE PHONE (no server round-trip). The libraries are loaded only when you tap export,
 * so they don't make the app slower to open.
 */
import { TRANSFER, type Expense } from "./types";

export interface ExportInput {
  items: Expense[];
  /** "November 2026" · "2026" · "1 Oct – 30 Nov 2026" */
  periodLabel: string;
  /** "vs last month" — only when a comparison makes sense */
  compareLabel?: string;
  /** money spent in the previous period (same bank filter) */
  previousSpent?: number;
  account?: string;
  category?: string;
  emojiFor: (category: string) => string;
}

/** totals worked out from the entries themselves (so filters always match what's exported) */
function totals(items: Expense[]) {
  let spent = 0;
  let received = 0;
  const cats = new Map<string, { total: number; count: number }>();
  for (const e of items) {
    if (e.category === TRANSFER) continue; // own-account moves aren't spending / income
    if (e.type === "debit") {
      spent += e.amount;
      const c = cats.get(e.category) ?? { total: 0, count: 0 };
      c.total += e.amount;
      c.count++;
      cats.set(e.category, c);
    } else received += e.amount;
  }
  const byCategory = [...cats].map(([category, v]) => ({ category, ...v })).sort((a, b) => b.total - a.total);
  return { spent, received, saved: received - spent, byCategory };
}

const fileName = (i: ExportInput, ext: string) =>
  `AuraOrbit-expenses-${[i.periodLabel, i.account, i.category].filter(Boolean).join("-").replace(/[^\w-]+/g, "-")}.${ext}`;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const filtersLine = (i: ExportInput) =>
  [i.account ? `Bank: ${i.account}` : "All banks", i.category ? `Category: ${i.category}` : "All categories"].join("  ·  ");

const timeOf = (e: Expense) => (e.noTime ? "" : new Date(e.date).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }));
const dayOf = (e: Expense) => new Date(e.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const sorted = (items: Expense[]) => [...items].sort((a, b) => a.date.localeCompare(b.date));

// ───────────────────────────── 📊 Excel ─────────────────────────────

const BRAND = "FF4F46E5"; // indigo
const RED = "FFD32F2F";
const GREEN = "FF1B8A4B";

export async function exportExcel(i: ExportInput) {
  const { default: ExcelJS } = await import("exceljs");
  const t = totals(i.items);
  const wb = new ExcelJS.Workbook();
  wb.creator = "AuraOrbit";
  wb.created = new Date();
  const money = "₹#,##0.00";

  // ── Sheet 1: Summary ──
  const s = wb.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  s.columns = [{ width: 28 }, { width: 12 }, { width: 18 }, { width: 14 }];
  s.mergeCells("A1:D1");
  s.getCell("A1").value = "AuraOrbit — Expense statement";
  s.getCell("A1").font = { bold: true, size: 16, color: { argb: "FFFFFFFF" } };
  s.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  s.getRow(1).height = 30;
  s.getCell("A2").value = i.periodLabel;
  s.getCell("A2").font = { bold: true, size: 12 };
  s.getCell("A3").value = filtersLine(i);
  s.getCell("A3").font = { color: { argb: "FF666666" } };

  const box = (row: number, label: string, value: number, color: string) => {
    s.getCell(`A${row}`).value = label;
    s.getCell(`C${row}`).value = value;
    s.getCell(`C${row}`).numFmt = money;
    s.getCell(`C${row}`).font = { bold: true, size: 13, color: { argb: color } };
  };
  box(5, "Spent", t.spent, RED);
  box(6, "Received", t.received, GREEN);
  box(7, "Saved", t.saved, t.saved < 0 ? RED : "FF1F2937");
  if (i.previousSpent !== undefined && i.compareLabel) {
    s.getCell("A8").value = `Spent ${i.compareLabel.replace("vs ", "")}`;
    s.getCell("C8").value = i.previousSpent;
    s.getCell("C8").numFmt = money;
    if (i.previousSpent) {
      s.getCell("D8").value = (t.spent - i.previousSpent) / i.previousSpent;
      s.getCell("D8").numFmt = '+0%;[Red]-0%';
    }
  }

  const head = (row: number, labels: string[]) => {
    labels.forEach((l, c) => {
      const cell = s.getCell(row, c + 1);
      cell.value = l;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
    });
  };
  let r = 10;
  head(r++, ["Where it went", "Entries", "Amount", "% of spending"]);
  for (const c of t.byCategory) {
    s.getCell(r, 1).value = `${i.emojiFor(c.category)} ${c.category}`;
    s.getCell(r, 2).value = c.count;
    s.getCell(r, 3).value = c.total;
    s.getCell(r, 3).numFmt = money;
    s.getCell(r, 4).value = t.spent ? c.total / t.spent : 0;
    s.getCell(r, 4).numFmt = "0%";
    r++;
  }

  // ── Sheet 2: every entry (signed amounts → SUM works) ──
  const e = wb.addWorksheet("Entries", { views: [{ state: "frozen", ySplit: 1 }] });
  e.columns = [
    { header: "Date", key: "date", width: 13 },
    { header: "Time", key: "time", width: 10 },
    { header: "Description", key: "desc", width: 30 },
    { header: "Category", key: "category", width: 16 },
    { header: "Bank / card", key: "account", width: 18 },
    { header: "Type", key: "type", width: 10 },
    { header: "Amount", key: "amount", width: 15 },
    { header: "Note", key: "note", width: 30 },
  ];
  e.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  });
  for (const x of sorted(i.items)) {
    const row = e.addRow({
      date: new Date(x.date),
      time: timeOf(x),
      desc: x.merchant || x.note || x.category,
      category: x.category,
      account: x.account ?? "",
      type: x.category === TRANSFER ? "Transfer" : x.type === "debit" ? "Spent" : "Received",
      amount: x.type === "debit" ? -x.amount : x.amount,
      note: x.merchant ? x.note : "",
    });
    row.getCell("date").numFmt = "dd-mmm-yyyy";
    row.getCell("amount").numFmt = `[Color10]+${money};[Red]-${money}`;
    if (x.category === TRANSFER) row.font = { color: { argb: "FF888888" } };
  }
  e.autoFilter = { from: "A1", to: "H1" };

  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName(i, "xlsx"));
}

// ───────────────────────────── 📄 PDF ─────────────────────────────

/** PDF's built-in fonts only have Latin letters → "Rs" instead of ₹, and other scripts/emoji are dropped */
const latin = (s: string) => s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "").replace(/\s+/g, " ").trim();
const rs = (n: number) => `Rs ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PALETTE: [number, number, number][] = [
  [79, 70, 229],
  [236, 72, 153],
  [245, 158, 11],
  [16, 185, 129],
  [59, 130, 246],
  [239, 68, 68],
  [139, 92, 246],
  [20, 184, 166],
];

export async function exportPdf(i: ExportInput) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const t = totals(i.items);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 14; // margin

  // 🎨 header band
  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, W, 38, "F");
  doc.setFillColor(124, 58, 237);
  doc.rect(0, 34, W, 4, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("AuraOrbit", M, 15);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text("Expense statement", M, 22);
  doc.setFontSize(10);
  doc.text(latin(`${i.periodLabel}   |   ${filtersLine(i)}`), M, 29);
  doc.text(`Generated ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`, W - M, 15, { align: "right" });

  // 💳 three summary boxes
  const boxes: [string, number, [number, number, number], [number, number, number]][] = [
    ["Spent", t.spent, [254, 226, 226], [185, 28, 28]],
    ["Received", t.received, [220, 252, 231], [21, 128, 61]],
    ["Saved", t.saved, [224, 231, 255], t.saved < 0 ? [185, 28, 28] : [55, 48, 163]],
  ];
  const bw = (W - 2 * M - 8) / 3;
  boxes.forEach(([label, value, bg, fg], k) => {
    const x = M + k * (bw + 4);
    doc.setFillColor(...bg);
    doc.roundedRect(x, 46, bw, 22, 3, 3, "F");
    doc.setTextColor(90, 90, 90);
    doc.setFontSize(9);
    doc.text(label, x + 4, 53);
    doc.setTextColor(...fg);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(rs(value), x + 4, 63);
    doc.setFont("helvetica", "normal");
  });
  let y = 76;
  if (i.previousSpent && i.compareLabel) {
    const pct = Math.round(((t.spent - i.previousSpent) / i.previousSpent) * 100);
    doc.setFontSize(9.5);
    doc.setTextColor(pct > 0 ? 185 : 21, pct > 0 ? 28 : 128, pct > 0 ? 28 : 61);
    doc.text(`Spending ${pct > 0 ? "+" : ""}${pct}% ${i.compareLabel} (${rs(i.previousSpent)})`, M, y);
    y += 7;
  }

  // 🧭 where it went — coloured bars
  if (t.byCategory.length) {
    doc.setTextColor(30, 30, 30);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("Where it went", M, y + 2);
    doc.setFont("helvetica", "normal");
    y += 8;
    const top = t.byCategory[0].total;
    const barMax = W - 2 * M - 80;
    t.byCategory.slice(0, 8).forEach((c, k) => {
      const color = PALETTE[k % PALETTE.length];
      doc.setFontSize(9.5);
      doc.setTextColor(50, 50, 50);
      doc.text(latin(c.category) || "Other", M, y + 3.5);
      doc.setFillColor(238, 238, 242);
      doc.roundedRect(M + 38, y, barMax, 5, 2, 2, "F");
      doc.setFillColor(...color);
      doc.roundedRect(M + 38, y, Math.max(2, (c.total / top) * barMax), 5, 2, 2, "F");
      doc.text(`${rs(c.total)}  (${t.spent ? Math.round((c.total / t.spent) * 100) : 0}%)`, W - M, y + 3.5, { align: "right" });
      y += 8;
    });
    y += 4;
  }

  // 📋 every entry
  const rows = sorted(i.items);
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["Date", "Time", "Description", "Category", "Bank", "Amount"]],
    body: rows.map((x) => [
      dayOf(x),
      timeOf(x),
      latin(x.merchant || x.note || x.category).slice(0, 42),
      latin(x.category),
      latin(x.account ?? ""),
      `${x.type === "debit" ? "-" : "+"}${rs(x.amount)}`,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [247, 247, 252] },
    columnStyles: { 5: { halign: "right", fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section !== "body" || d.column.index !== 5) return;
      const x = rows[d.row.index];
      d.cell.styles.textColor = x.category === TRANSFER ? [130, 130, 130] : x.type === "debit" ? [185, 28, 28] : [21, 128, 61];
    },
  });

  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(140, 140, 140);
    const H = doc.internal.pageSize.getHeight();
    doc.text("Generated by AuraOrbit  ·  Transfers between your own accounts are listed but not counted in the totals.", M, H - 8);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 8, { align: "right" });
  }

  download(doc.output("blob"), fileName(i, "pdf"));
}
