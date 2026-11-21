import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok({
    poId,
    unpaidCount: 2,
    unpaidBuyers: ["Tania Ju", "David Liman"],
    reminderTemplate:
      "Halo! Jangan lupa selesaikan pembayaran PO Merch Staff COMPFEST 18 sebelum 28 Nov 2026 di https://merchee.id/po/merch-staff-compfest-18",
  });
}
