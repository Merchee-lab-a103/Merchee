import { NextRequest, NextResponse } from "next/server";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const dummyContent = `Rekap PO ${poId} - Per Barang, Per Bidang, Per Orang`;
  return new NextResponse(dummyContent, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="rekap-${poId}.xlsx"`,
    },
  });
}
