import { NextRequest, NextResponse } from "next/server";
import { parseBody } from "@/lib/api-stub";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const body = await parseBody<{
    sections: Array<"SUMMARY" | "CASH_IN" | "VENDOR_PAYMENTS" | "ALL_ORDERS">;
    format: "XLSX" | "PDF";
  }>(req);

  const ext = body.format === "PDF" ? "pdf" : "xlsx";
  const contentType =
    body.format === "PDF"
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  return new NextResponse(
    `Laporan Keuangan ${poId} (${(body.sections ?? []).join(", ")})`,
    {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="laporan-keuangan-${poId}.${ext}"`,
      },
    },
  );
}
