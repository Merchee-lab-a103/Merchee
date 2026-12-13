import { requirePoOwner } from "@/lib/auth-session";
import { member } from "@/lib/distribution";
import { shortDateTime } from "@/lib/format";
import { getWorkflowOrders, invalidStage } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import { downloadReport } from "@/lib/report-files";

/** Daftar pengambilan sebagai XLSX: siapa saja yang sudah dan belum mengambil. */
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
  const orders = await prisma.$transaction((tx) => getWorkflowOrders(tx, poId));
  const staff = po.targetType === "STAFF";
  return downloadReport(
    `Daftar pengambilan ${po.title}`,
    [
      {
        name: "Daftar pengambilan",
        headers: [
          "Nama",
          ...(staff ? ["Bidang"] : []),
          "Isi pesanan",
          "Status",
          "Diambil",
        ],
        rows: orders.map((order) => {
          const m = member(order);
          return [
            m.buyerName,
            ...(staff ? [order.subsection?.name ?? "—"] : []),
            m.packageSummary,
            m.claimed
              ? "Sudah diambil"
              : m.claimable
                ? "Belum diambil"
                : "Belum lunas",
            order.claimedAt
              ? shortDateTime(order.claimedAt.toISOString())
              : null,
          ];
        }),
      },
    ],
    "XLSX",
  );
}
