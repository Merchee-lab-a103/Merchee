import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  return ok({
    id: "po_01",
    slug,
    title: "Merch Staff COMPFEST 18",
    status: "OPEN",
    orderDeadline: "2026-11-28T23:59:00+07:00",
    sizeChangeDeadline: "2026-11-27T23:59:00+07:00",
    packages: [],
    standaloneProducts: [],
    subsections: [{ id: "sub_01", name: "IT Development" }],
    paymentMethods: [
      {
        id: "pm_01",
        providerCode: "BCA",
        accountNumber: "5271984321",
        accountName: "Joachim Susatiyo",
      },
    ],
  });
}
