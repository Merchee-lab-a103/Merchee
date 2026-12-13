import type { PoStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";

export type ScheduleEditable = {
  /** Batas pesan & bayar dan batas ganti ukuran. */
  deadlines: boolean;
  distributionDate: boolean;
  distributionLocation: boolean;
};

/**
 * Bagian jadwal yang masih boleh diubah. Batas waktu hanya saat Draf. Tanggal
 * pembagian sampai PO ditutup, karena tenggat vendor dihitung darinya saat pesanan
 * dikirim dari Rekap; PO lama yang ditutup tanpa tanggal boleh mengisinya sekali.
 * Lokasi sampai ada pesanan siap diambil, karena notifikasi ke pembeli memuat
 * lokasinya.
 */
export async function scheduleEditable(po: {
  id: string;
  status: PoStatus;
  distributionDate: Date | null;
}): Promise<ScheduleEditable> {
  const handedOut =
    po.status === "CLOSED" &&
    (await prisma.order.count({
      where: {
        poId: po.id,
        status: { in: ["READY_FOR_PICKUP", "PICKED_UP"] },
      },
    })) > 0;
  return {
    deadlines: po.status === "DRAFT",
    distributionDate:
      po.status === "DRAFT" ||
      po.status === "OPEN" ||
      (po.status === "CLOSED" && !po.distributionDate),
    distributionLocation: po.status !== "COMPLETED" && !handedOut,
  };
}
