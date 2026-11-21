import { NextRequest, NextResponse } from "next/server";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string; vendorOrderId: string }> },
) {
  const { vendorOrderId } = await params;
  return new NextResponse(`Rincian Ukuran & Desain Vendor ${vendorOrderId}`, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="rincian-vendor-${vendorOrderId}.pdf"`,
    },
  });
}
