import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

type Cell = string | number | null;
export type ReportTable = { name: string; headers: string[]; rows: Cell[][] };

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

export async function downloadReport(
  title: string,
  tables: ReportTable[],
  format: "PDF" | "XLSX",
) {
  if (format === "XLSX") {
    const book = new ExcelJS.Workbook();
    for (const table of tables) {
      const sheet = book.addWorksheet(table.name, {
        views: [{ state: "frozen", ySplit: 1 }],
      });
      sheet.addRow(table.headers).font = { bold: true };
      sheet.addRows(table.rows);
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
    info: { Title: title },
  });
  const bytes = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.once("error", reject);
    doc.once("end", () => resolve(Buffer.concat(chunks)));
  });
  doc.fontSize(18).text(title).moveDown();
  for (const table of tables) {
    doc.font("Helvetica-Bold").fontSize(13).text(table.name);
    doc.moveDown(0.4);
    if (!table.rows.length)
      doc.font("Helvetica").fontSize(10).text("Belum ada data.");
    for (const row of table.rows) {
      doc
        .font("Helvetica")
        .fontSize(10)
        .text(
          table.headers
            .map((header, index) => `${header}: ${row[index] ?? "–"}`)
            .join("  |  "),
        )
        .moveDown(0.3);
    }
    doc.moveDown();
  }
  doc.end();
  return response(Uint8Array.from(await bytes), title, format);
}

export function describeOptions(options: Record<string, string>) {
  return Object.entries(options)
    .map(([key, value]) => `${key}: ${value}`)
    .join(", ");
}
