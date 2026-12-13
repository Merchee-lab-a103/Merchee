import { requirePoOwner } from "@/lib/auth-session";
import {
  invalidStage,
  readRecap,
  summarizeBuyers,
  summarizeProducts,
  summarizeSubsections,
} from "@/lib/po-workflow";
import { describeOptions, downloadReport } from "@/lib/report-files";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/pos/[poId]/recap/export">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  if (po.status !== "CLOSED" && po.status !== "COMPLETED")
    return invalidStage();
  const { orders, subsections } = await readRecap(poId);
  // PO umum tidak punya bidang: tanpa sheet dan kolom bidang.
  const staff = po.targetType === "STAFF";
  return downloadReport(
    `Rekap ${po.title}`,
    [
      {
        name: "Per barang",
        headers: ["Barang", "Vendor", "Varian", "Jumlah"],
        rows: summarizeProducts(orders.flatMap((o) => o.items)).flatMap(
          (product) =>
            product.breakdown.map((row) => [
              product.name,
              product.vendorName,
              describeOptions(row.options),
              row.qty,
            ]),
        ),
      },
      ...(staff
        ? [
            {
              name: "Per bidang",
              headers: ["Bidang", "Paket", "Barang", "Varian", "Jumlah"],
              rows: summarizeSubsections(orders, subsections).flatMap((s) => [
                [s.name, s.packageCount, null, null, null],
                ...s.products.flatMap((p) =>
                  p.breakdown.map((r) => [
                    s.name,
                    null,
                    p.name,
                    describeOptions(r.options),
                    r.qty,
                  ]),
                ),
              ]),
            },
          ]
        : []),
      {
        name: "Per orang",
        headers: [
          "Pembeli",
          ...(staff ? ["Bidang"] : []),
          "Paket",
          "Barang",
          "Varian",
          "Jumlah",
        ],
        rows: summarizeBuyers(orders).flatMap((buyer) =>
          buyer.items.map((item) => [
            buyer.buyerName,
            ...(staff ? [buyer.subsectionName] : []),
            item.packageName,
            item.productName,
            describeOptions(item.options),
            item.quantity,
          ]),
        ),
      },
    ],
    "XLSX",
  );
}
