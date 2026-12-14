import {
  stageEntry,
  stages,
  stageStates,
  type History,
} from "@/modules/vendor/model";

/** Riwayat yang ditambahkan sisi PIC saat bukti pelunasan dikirim ke vendor. */
export const FINAL_PROOF_SENT = "Bukti pelunasan dikirim";
/** Riwayat saat PIC mengirim bukti DP (bersama pesanannya, atau bukti ulang). */
export const DP_PROOF_SENT = "Bukti DP dikirim";

/**
 * Status satu pembayaran ke vendor berakun Merchee:
 * NONE tidak perlu dibayar, UNPAID belum ada bukti, PENDING menunggu konfirmasi
 * vendor, NOT_RECEIVED vendor bilang belum masuk, CONFIRMED dikonfirmasi vendor.
 */
export type PaymentState = {
  status: "NONE" | "UNPAID" | "PENDING" | "NOT_RECEIVED" | "CONFIRMED";
  at: string | null;
  /** Alasan vendor saat bilang pembayaran belum masuk. */
  note?: string;
};

/** Progres pesanan di portal vendor, seperti yang dilihat PIC. */
export type VendorProgress = {
  state: string;
  dueDate: string;
  /** Diterima, Bahan, Dikerjakan, QC, Dikirim beserta tanggal tercapainya. */
  stages: { label: string; at: string | null }[];
  /** Indeks tahap sekarang; -1 = DP belum dikonfirmasi vendor. */
  current: number;
  updatedAt: string | null;
  dp: PaymentState;
  final: PaymentState;
  shortages: { name: string; variant: string; qty: number }[];
  replacementSentAt: string | null;
};

type PortalOrder = {
  state: string;
  dueDate: string;
  dpAmount: number;
  finalAmount: number;
  dpProofKey?: string | null;
  history: unknown;
  shortages: unknown;
  replacementSentAt: Date | null;
};

const at = (history: History[], action: string) =>
  history.find((entry) => entry.action === action)?.at ?? null;

/** Entri terakhir di antara `actions`. */
const latest = (history: History[], actions: string[]) =>
  history.findLast((entry) => actions.includes(entry.action));

const notReceived = ({ at, note }: History): PaymentState => ({
  status: "NOT_RECEIVED",
  at,
  ...(note && { note }),
});

export function progressOf(order: PortalOrder): VendorProgress {
  const history = (
    Array.isArray(order.history) ? order.history : []
  ) as History[];
  const received =
    at(history, "DP dikonfirmasi") ?? at(history, "Pesanan diterima");
  const index =
    order.state === "DONE"
      ? stages.length - 1
      : stageStates.indexOf(order.state);

  const dpConfirmed = at(history, "DP dikonfirmasi");
  const dpLast = latest(history, [DP_PROOF_SENT, "DP belum masuk"]);
  const dp: PaymentState = !order.dpAmount
    ? { status: "NONE", at: null }
    : dpConfirmed
      ? { status: "CONFIRMED", at: dpConfirmed }
      : dpLast?.action === "DP belum masuk"
        ? notReceived(dpLast)
        : order.dpProofKey
          ? { status: "PENDING", at: dpLast?.at ?? null }
          : { status: "UNPAID", at: null };

  const finalConfirmed = at(history, "Pelunasan dikonfirmasi");
  const finalLast = latest(history, [
    FINAL_PROOF_SENT,
    "Pelunasan belum masuk",
  ]);
  const final: PaymentState = !order.finalAmount
    ? { status: "NONE", at: null }
    : finalConfirmed
      ? { status: "CONFIRMED", at: finalConfirmed }
      : finalLast?.action === "Pelunasan belum masuk"
        ? notReceived(finalLast)
        : finalLast
          ? { status: "PENDING", at: finalLast.at }
          : { status: "UNPAID", at: null };

  return {
    state: order.state,
    dueDate: order.dueDate,
    stages: stages.map((label, i) => ({
      label,
      at: i === 0 ? received : (stageEntry(history, label)?.at ?? null),
    })),
    current: index,
    updatedAt: history.at(-1)?.at ?? null,
    dp,
    final,
    shortages: Array.isArray(order.shortages)
      ? (order.shortages as VendorProgress["shortages"])
      : [],
    replacementSentAt: order.replacementSentAt?.toISOString() ?? null,
  };
}
