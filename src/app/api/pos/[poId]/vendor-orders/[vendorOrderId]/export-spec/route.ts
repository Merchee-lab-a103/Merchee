import { fail } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { invalidStage } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import { describeOptions, downloadReport } from "@/lib/report-files";
import { getVendorOrders, vendorSpec } from "@/lib/vendor-orders";

export async function GET(
  _req: Request,
  {
    params,
  }: RouteContext<"/api/pos/[poId]/vendor-orders/[vendorOrderId]/export-spec">,
) {
  const { poId, vendorOrderId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  if (po.status !== "CLOSED" && po.status !== "COMPLETED")
    return invalidStage();
  const { result } = await getVendorOrders(prisma, poId);
  const order = result.find(({ view }) => view.id === vendorOrderId);
  if (!order) return fail("Pesanan vendor tidak ditemukan.", 404, "NOT_FOUND");
  return downloadReport(
    `Rincian ${po.title} - ${order.view.vendorName}`,
    [
      {
        name: "Rincian barang dan varian",
        headers: ["Barang", "Varian", "Jumlah"],
        kinds: ["text", "text", "number"],
        rows: vendorSpec(order.group).flatMap((product) =>
          product.breakdown.map((row) => [
            product.name,
            describeOptions(row.options),
            row.qty,
          ]),
        ),
      },
    ],
    "PDF",
  );
}
