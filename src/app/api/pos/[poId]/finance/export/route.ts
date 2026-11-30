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
  const tables: Record<ReportSection, ReportTable> = {
    SUMMARY: {
      name: "Ringkasan keuangan",
      headers: ["Rincian", "Nilai"],
      rows: [
        ["Uang masuk", finance.totalCashIn],
        [
          "Bayar vendor",
          finance.missingCosts.length ? null : finance.totalCashOut,
        ],
        ["Sisa kas", finance.missingCosts.length ? null : finance.netProfit],
        ["Pesanan", finance.totalOrders],
        ["Bidang", finance.totalSubsections],
      ],
    },
    CASH_IN: {
      name: "Uang masuk",
      headers: ["Barang atau paket", "Jumlah", "Harga", "Total"],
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
      rows: finance.cashOutDetails.map((r) => [
        r.vendorName,
        r.itemsSummary,
        r.total,
        r.status,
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
      headers: ["Pembeli", "Bidang", "Status", "Pesanan", "Total"],
      rows: buyers.map((r) => [
        r.buyerName,
        r.subsectionName,
        r.status,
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
  return downloadReport(
    `Laporan keuangan ${po.title}`,
    sections.map((section) => tables[section]),
    body.format,
  );
}
