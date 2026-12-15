import { existsSync } from "node:fs";
import { join } from "node:path";

import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

type Cell = string | number | null;
/** Cara menampilkan isi kolom: uang jadi "Rp300.000", link jadi "Lihat bukti". */
export type ColumnKind = "text" | "number" | "money" | "link";
export type ReportTable = {
  name: string;
  headers: string[];
  rows: Cell[][];
  /** Per kolom; kosong = teks. */
  kinds?: ColumnKind[];
  /**
   * Tabel ringkasan (baris: label, nilai) yang di PDF digambar sebagai kotak angka.
   * Isinya jenis nilai tiap baris.
   */
  stats?: ColumnKind[];
};
export type ReportOptions = {
  /** Baris kecil di bawah judul PDF, mis. nama organisasi. */
  subtitle?: string;
};

function response(
  bytes: Uint8Array<ArrayBuffer>,
  title: string,
  format: "PDF" | "XLSX",
) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    dateStyle: "short",
  }).format(new Date());
  const safeTitle = title
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 95);
  return new Response(bytes, {
    headers: {
      "Content-Type":
        format === "PDF"
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeTitle || "merchee"}-${date}.${format.toLowerCase()}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const color = {
  text: "#0b1b3f",
  secondary: "#3d4b6b",
  muted: "#4a5878",
  border: "#dde5f6",
  tint: "#f4f7ff",
  primary: "#2f5ce8",
};
const generated = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  dateStyle: "long",
});
const rupiah = (value: number) => `Rp${value.toLocaleString("id-ID")}`;

/** Isi sel sebagai teks untuk PDF. */
function display(value: Cell, kind: ColumnKind = "text") {
  if (value === null || value === "") return "–";
  if (kind === "money" && typeof value === "number") return rupiah(value);
  if (kind === "number" && typeof value === "number")
    return value.toLocaleString("id-ID");
  if (kind === "link") return "Lihat bukti";
  return String(value);
}

export async function downloadReport(
  title: string,
  tables: ReportTable[],
  format: "PDF" | "XLSX",
  options: ReportOptions = {},
) {
  if (format === "XLSX") {
    const book = new ExcelJS.Workbook();
    for (const table of tables) {
      const sheet = book.addWorksheet(table.name, {
        views: [{ state: "frozen", ySplit: 1 }],
      });
      // Baris judul berwarna dengan filter, supaya mudah dibaca dan disaring.
      const header = sheet.addRow(table.headers);
      header.font = { bold: true, color: { argb: "FF0B1B3F" } };
      header.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF4F7FF" },
        };
        cell.border = {
          bottom: { style: "thin", color: { argb: "FFDDE5F6" } },
        };
      });
      if (table.rows.length && !table.stats)
        sheet.autoFilter = {
          from: { row: 1, column: 1 },
          to: { row: 1, column: table.headers.length },
        };
      table.rows.forEach((values, r) => {
        const row = sheet.addRow(values);
        values.forEach((value, c) => {
          const kind =
            table.stats && c === 1 ? table.stats[r] : table.kinds?.[c];
          const cell = row.getCell(c + 1);
          // Angka tetap angka (bisa dijumlah), hanya tampilannya Rupiah.
          if (kind === "money" && typeof value === "number")
            cell.numFmt = '"Rp"#,##0';
          if (kind === "link" && typeof value === "string" && value)
            cell.value = { text: value, hyperlink: value };
        });
      });
      sheet.columns.forEach((column, i) => {
        column.width = Math.min(
          55,
          table.rows.reduce(
            (max, row) => Math.max(max, String(row[i] ?? "").length + 2),
            Math.max(14, table.headers[i].length + 2),
          ),
        );
      });
    }
    return response(
      Uint8Array.from(new Uint8Array(await book.xlsx.writeBuffer())),
      title,
      format,
    );
  }
  const doc = new PDFDocument({
    margin: 40,
    size: "A4",
    bufferPages: true,
    info: { Title: title },
  });
  const bytes = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.once("error", reject);
    doc.once("end", () => resolve(Buffer.concat(chunks)));
  });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom - 24;
  let y = doc.page.margins.top;
  const ensure = (height: number) => {
    if (y + height <= bottom()) return;
    doc.addPage();
    y = doc.page.margins.top;
  };

  // Kepala: logo + Merchee, judul, keterangan.
  const logo = join(process.cwd(), "public", "logo-png.png");
  if (existsSync(logo)) doc.image(logo, left, y, { width: 22, height: 22 });
  doc
    .font("Helvetica-Bold")
    .fontSize(13)
    .fillColor(color.text)
    .text("Merchee", left + 30, y + 4, { lineBreak: false });
  y += 40;
  doc.font("Helvetica-Bold").fontSize(20).fillColor(color.text);
  doc.text(title, left, y, { width });
  y = doc.y + 4;
  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor(color.secondary)
    .text(
      [options.subtitle, `Dibuat ${generated.format(new Date())}`]
        .filter(Boolean)
        .join(" · "),
      left,
      y,
      { width },
    );
  y = doc.y + 22;

  for (const table of tables) {
    ensure(60);
    doc.font("Helvetica-Bold").fontSize(13).fillColor(color.text);
    doc.text(table.name, left, y, { width });
    y = doc.y + 8;
    if (!table.rows.length) {
      doc.font("Helvetica").fontSize(10).fillColor(color.muted);
      doc.text("Belum ada data.", left, y, { width });
      y = doc.y + 20;
      continue;
    }
    if (table.stats) drawStats(table);
    else drawTable(table);
    y += 22;
  }

  /** Ringkasan: kotak angka, empat per baris. */
  function drawStats(table: ReportTable) {
    const perRow = Math.min(4, table.rows.length);
    const gap = 10;
    const boxWidth = (width - gap * (perRow - 1)) / perRow;
    const boxHeight = 56;
    table.rows.forEach(([label, value], i) => {
      const column = i % perRow;
      if (column === 0) {
        if (i > 0) y += boxHeight + gap;
        ensure(boxHeight);
      }
      const x = left + column * (boxWidth + gap);
      doc
        .roundedRect(x, y, boxWidth, boxHeight, 8)
        .fillAndStroke(color.tint, color.border);
      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor(color.secondary)
        .text(String(label ?? ""), x + 12, y + 11, {
          width: boxWidth - 24,
          lineBreak: false,
        });
      doc
        .font("Helvetica-Bold")
        .fontSize(15)
        .fillColor(color.text)
        .text(display(value, table.stats?.[i]), x + 12, y + 27, {
          width: boxWidth - 24,
          lineBreak: false,
        });
    });
    y += boxHeight;
  }

  /** Tabel: judul kolom berlatar, garis tipis antarbaris, angka rata kanan. */
  function drawTable(table: ReportTable) {
    const pad = 6;
    const kinds = table.headers.map((_, c) => table.kinds?.[c] ?? "text");
    const cells = table.rows.map((row) =>
      table.headers.map((_, c) => display(row[c] ?? null, kinds[c])),
    );
    // Lebar alami tiap kolom, lalu disusutkan kalau melebihi halaman.
    doc.font("Helvetica").fontSize(9);
    const natural = table.headers.map((header, c) =>
      Math.min(
        260,
        Math.max(
          doc.font("Helvetica-Bold").widthOfString(header.toUpperCase()),
          ...cells.map((row) => doc.font("Helvetica").widthOfString(row[c])),
        ) +
          pad * 2,
      ),
    );
    const total = natural.reduce((a, b) => a + b, 0);
    const widths = natural.map((w) => (w / total) * width);
    const right = (c: number) => kinds[c] === "money" || kinds[c] === "number";

    const header = () => {
      const height = 22;
      doc.rect(left, y, width, height).fill(color.tint);
      let x = left;
      table.headers.forEach((text, c) => {
        doc
          .font("Helvetica-Bold")
          .fontSize(8)
          .fillColor(color.secondary)
          .text(text.toUpperCase(), x + pad, y + 7, {
            width: widths[c] - pad * 2,
            align: right(c) ? "right" : "left",
            lineBreak: false,
          });
        x += widths[c];
      });
      y += height;
    };

    ensure(44);
    header();
    cells.forEach((row, r) => {
      doc.font("Helvetica").fontSize(9);
      const height =
        Math.max(
          ...row.map((text, c) =>
            doc.heightOfString(text, { width: widths[c] - pad * 2 }),
          ),
        ) +
        pad * 2;
      if (y + height > bottom()) {
        doc.addPage();
        y = doc.page.margins.top;
        header();
      }
      let x = left;
      row.forEach((text, c) => {
        const url = kinds[c] === "link" ? table.rows[r][c] : null;
        doc
          .font("Helvetica")
          .fontSize(9)
          .fillColor(
            typeof url === "string" && url ? color.primary : color.text,
          )
          .text(text, x + pad, y + pad, {
            width: widths[c] - pad * 2,
            align: right(c) ? "right" : "left",
            ...(typeof url === "string" && url ? { link: url } : {}),
          });
        x += widths[c];
      });
      y += height;
      doc
        .moveTo(left, y)
        .lineTo(left + width, y)
        .lineWidth(0.5)
        .strokeColor(color.border)
        .stroke();
    });
  }

  // Kaki halaman di semua halaman.
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(pages.start + i);
    const margin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const footerY = doc.page.height - margin + 10;
    doc.font("Helvetica").fontSize(8).fillColor(color.muted);
    doc.text(`Dibuat dengan Merchee · ${title}`, left, footerY, {
      width: width / 2,
      lineBreak: false,
    });
    doc.text(
      `Halaman ${i + 1} dari ${pages.count}`,
      left + width / 2,
      footerY,
      {
        width: width / 2,
        align: "right",
        lineBreak: false,
      },
    );
    doc.page.margins.bottom = margin;
  }
  doc.end();
  return response(Uint8Array.from(await bytes), title, format);
}

export function describeOptions(options: Record<string, string>) {
  return Object.entries(options)
    .map(([key, value]) => `${key}: ${value}`)
    .join(", ");
}
