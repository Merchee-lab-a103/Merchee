import { requirePoOwner } from "@/lib/auth-session";
import { member, readDistribution } from "@/lib/distribution";
import { shortDateTime } from "@/lib/format";
import { getWorkflowOrders, invalidStage } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import { downloadReport, type ReportTable } from "@/lib/report-files";

/** Urutan di daftar: yang belum diambil dulu, lalu belum lunas, lalu yang sudah. */
const statusOrder = ["Belum diambil", "Belum lunas", "Sudah diambil"];

/**
 * Daftar pengambilan sebagai XLSX. PO staff: ringkasan per bidang, lalu daftar
 * anggota urut bidang; PO umum: daftar pembeli saja.
 */
export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/pos/[poId]/distribution/export">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  // Sama dengan halaman Pembagian: setelah barang datang.
  if (
    (po.status !== "CLOSED" || po.currentStep < 5) &&
    po.status !== "COMPLETED"
  )
    return invalidStage();
  const staff = po.targetType === "STAFF";
  const [orders, sections] = await prisma.$transaction(async (tx) =>
    Promise.all([
      getWorkflowOrders(tx, poId),
      staff ? readDistribution(tx, poId) : [],
    ]),
  );

  const rows = orders
    .map((order) => {
      const m = member(order);
      const status = m.claimed
        ? "Sudah diambil"
        : m.claimable
          ? "Belum diambil"
          : "Belum lunas";
      return {
        bidang: order.subsection?.name ?? "—",
        name: m.buyerName,
        items: m.packageSummary,
        status,
        at: order.claimedAt
          ? shortDateTime(order.claimedAt.toISOString())
          : null,
      };
    })
    .sort(
      (a, b) =>
        (staff ? a.bidang.localeCompare(b.bidang, "id") : 0) ||
        statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) ||
        a.name.localeCompare(b.name, "id"),
    );

  const list: ReportTable = {
    name: "Daftar pengambilan",
    headers: [
      ...(staff ? ["Bidang"] : []),
      "Nama",
      "Isi paket",
      "Status",
      "Diambil pada",
    ],
    rows: rows.map((row) => [
      ...(staff ? [row.bidang] : []),
      row.name,
      row.items,
      row.status,
      row.at,
    ]),
  };
  const summary: ReportTable = {
    name: "Ringkasan per bidang",
    headers: [
      "Bidang",
      "HR",
      "Sudah diambil",
      "Belum diambil",
      "Belum lunas",
      "Total",
      "Status",
    ],
    kinds: ["text", "text", "number", "number", "number", "number", "text"],
    rows: sections.map((s) => {
      const unpaid = s.members.filter((m) => !m.claimable).length;
      return [
        s.name,
        s.hrName,
        s.claimedCount,
        s.totalCount - s.claimedCount - unpaid,
        unpaid,
        s.totalCount,
        s.status === "COMPLETED"
          ? "Selesai"
          : s.status === "SHORTAGE"
            ? `Kurang ${s.shortageCount}`
            : "Belum selesai",
      ];
    }),
  };
  return downloadReport(
    `Daftar pengambilan ${po.title}`,
    staff ? [summary, list] : [list],
    "XLSX",
  );
}
