import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  return ok({
    poSlug: slug,
    order: {
      id: "ord_01",
      fullName: "Muhammad Garuda",
      subsectionName: "IT Development",
      status: "PAID",
      rejectionReason: null,
      totalAmount: 150000,
      canChangeOptions: true,
      sizeChangeDeadline: "2026-11-27T23:59:00+07:00",
      timeline: [
        { status: "UNPAID", timestamp: "2026-11-20T10:00:00+07:00" },
        {
          status: "PENDING_VERIFICATION",
          timestamp: "2026-11-20T10:05:00+07:00",
        },
        { status: "PAID", timestamp: "2026-11-20T12:30:00+07:00" },
      ],
      items: [
        {
          name: "Paket Staff - Kaos Panitia",
          selectedOptions: { Ukuran: "L", Lengan: "Pendek" },
        },
        { name: "Tumbler (Satuan)", selectedOptions: {} },
      ],
      hrContact: {
        hrName: "Hasya Azzahra",
        subsectionName: "IT Development",
        hrWhatsapp: "6281234567890",
        distributionDate: "2026-12-10",
        distributionLocation: "Sekretariat COMPFEST",
      },
    },
  });
}
