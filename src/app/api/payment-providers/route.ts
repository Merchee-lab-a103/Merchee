import { ok } from "@/lib/api-stub";

export async function GET() {
  return ok([
    { code: "BCA", name: "BCA", type: "BANK", logoUrl: "/logos/bca.svg" },
    {
      code: "MANDIRI",
      name: "Mandiri",
      type: "BANK",
      logoUrl: "/logos/mandiri.svg",
    },
    { code: "BNI", name: "BNI", type: "BANK", logoUrl: "/logos/bni.svg" },
    { code: "BRI", name: "BRI", type: "BANK", logoUrl: "/logos/bri.svg" },
    {
      code: "GOPAY",
      name: "GoPay",
      type: "EWALLET",
      logoUrl: "/logos/gopay.svg",
    },
    { code: "OVO", name: "OVO", type: "EWALLET", logoUrl: "/logos/ovo.svg" },
    { code: "DANA", name: "DANA", type: "EWALLET", logoUrl: "/logos/dana.svg" },
    { code: "QRIS", name: "QRIS", type: "QRIS", logoUrl: "/logos/qris.svg" },
  ]);
}
