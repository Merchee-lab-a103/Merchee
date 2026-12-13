import type { NextRequest } from "next/server";
import { fail, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { isRecord } from "@/lib/buyer-variants";
import { getPoFinance } from "@/lib/po-finance";
import {
  getWorkflowOrders,
  invalidStage,
  requireSameOrigin,
  summarizeBuyers,
} from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import {
  describeOptions,
  downloadReport,
  type ReportTable,
} from "@/lib/report-files";
import type { ReportSection } from "@/lib/api/types";

/** Status bayar vendor dan pesanan, sama dengan label di layar. */
const vendorStatus: Record<string, string> = {
  UNPAID: "Belum dibayar",
  DP_PAID: "DP dibayar",
  PAID: "Lunas",
  UNRECORDED: "Belum dicatat",
};
const orderStatus: Record<string, string> = {
  UNPAID: "Belum bayar",
  PENDING_VERIFICATION: "Perlu dicek",
  REJECTED: "Ditolak",
};

const available = new Set([
  "SUMMARY",
  "CASH_IN",
  "VENDOR_PAYMENTS",
  "ALL_ORDERS",
]);

export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/finance/export">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  if (po.status !== "CLOSED" && po.status !== "COMPLETED")
    return invalidStage();
  const body = await parseBody<unknown>(req);
  if (
    !isRecord(body) ||
    (body.format !== "XLSX" && body.format !== "PDF") ||
    !Array.isArray(body.sections) ||
    !body.sections.length ||
    !body.sections.every(
      (section) => typeof section === "string" && available.has(section),
    )
  )
    return fail("Pilih bagian laporan dan format yang valid.");
  const sections = [...new Set(body.sections as ReportSection[])];
  const { finance, buyers } = await prisma.$transaction(
    async (tx) => ({
      finance: await getPoFinance(tx, poId),
      buyers: sections.includes("ALL_ORDERS")
        ? summarizeBuyers(await getWorkflowOrders(tx, poId))
        : [],
    }),
    { isolationLevel: "RepeatableRead" },
  );
  const staff = po.targetType === "STAFF";
  const tables: Record<ReportSection, ReportTable> = {
    SUMMARY: {
      name: "Ringkasan keuangan",
      headers: ["Rincian", "Nilai"],
      // PDF: kotak angka. Jenis nilai tiap baris, urutannya sama dengan `rows`.
      stats: [
        "money",
        "money",
        "money",
        "number",
        ...(staff ? ["number" as const] : []),
      ],
      rows: [
        ["Uang masuk", finance.totalCashIn],
        [
          "Bayar vendor",
          finance.missingCosts.length ? null : finance.totalCashOut,
        ],
        ["Keuntungan", finance.missingCosts.length ? null : finance.netProfit],
        ["Pesanan", finance.totalOrders],
        // PO umum tidak punya bidang.
        ...(staff ? [["Bidang", finance.totalSubsections]] : []),
      ],
    },
    CASH_IN: {
      name: "Uang masuk",
      headers: ["Barang atau paket", "Jumlah", "Harga", "Total"],
      kinds: ["text", "number", "money", "money"],
      rows: finance.cashInDetails.map((r) => [
        r.itemName,
        r.soldQty,
        r.unitPrice,
        r.total,
      ]),
    },
    VENDOR_PAYMENTS: {
      name: "Bayar vendor",
      headers: ["Vendor", "Barang", "Total", "Status", "Bukti"],
      kinds: ["text", "text", "money", "text", "link"],
      rows: finance.cashOutDetails.map((r) => [
        r.vendorName,
        r.itemsSummary,
        r.total,
        vendorStatus[r.status] ?? r.status,
        r.proofUrl
          ? new URL(
              r.proofUrl,
              process.env.NEXT_PUBLIC_APP_URL || req.url,
            ).toString()
          : null,
      ]),
    },
    ALL_ORDERS: {
      name: "Semua pesanan",
      headers: [
        "Pembeli",
        ...(staff ? ["Bidang"] : []),
        "Status",
        "Pesanan",
        "Total",
      ],
      kinds: [
        "text",
        ...(staff ? ["text" as const] : []),
        "text",
        "text",
        "money",
      ],
      rows: buyers.map((r) => [
        r.buyerName,
        ...(staff ? [r.subsectionName] : []),
        // Status sesudah lunas (dikirim ke vendor, produksi, dst.) tetap lunas.
        orderStatus[r.status] ?? "Lunas",
        r.items
          .map(
            (item) =>
              `${item.quantity} × ${item.productName}${item.packageName ? ` [${item.packageName}]` : ""} ${describeOptions(item.options)}`,
          )
          .join(" + "),
        r.totalAmount,
      ]),
    },
  };
  const organization = await prisma.organization.findUnique({
    where: { id: po.organizationId },
    select: { name: true },
  });
  return downloadReport(
    `Laporan keuangan ${po.title}`,
    sections.map((section) => tables[section]),
    body.format,
    { subtitle: organization?.name },
  );
}
