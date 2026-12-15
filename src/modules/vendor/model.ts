export const providers = ["BCA", "Mandiri", "BNI", "BRI", "GoPay"];
export const stages = ["Diterima", "Bahan", "Dikerjakan", "QC", "Dikirim"];

/** Riwayat lama mencatat tahap ketiga sebagai "Produksi". */
const oldStageNames: Record<string, string> = { Dikerjakan: "Produksi" };

/** Entri riwayat saat pesanan masuk `stage`, termasuk nama tahap lama. */
export const stageEntry = (history: History[], stage: string) =>
  history.find(
    ({ action }) => action === stage || action === oldStageNames[stage],
  );
export const stageStates = ["RECEIVED", "MATERIALS", "SEWING", "QC", "SHIPPED"];

export type Item = {
  name: string;
  variant: string;
  qty: number;
  designKey?: string;
  /**
   * Salinan barang di Ketersediaan vendor yang dipilih PIC saat meminta
   * penawaran: isian awal penawaran, sama dengan yang PIC lihat.
   */
  rule?: Pick<ProductRule, "minimum" | "price" | "days">;
};
export type History = {
  action: string;
  at: string;
  requestId: string;
  // Alasan vendor saat menolak pesanan / pembayaran belum masuk.
  note?: string;
};
export type ProductRule = {
  name: string;
  enabled: boolean;
  minimum: number;
  price: number;
  days: number;
};
export type Tier = { minimum: number; price: number };
export type Offer = {
  tiers: Tier[];
  delivery: string;
  dp: number;
  total: number;
};

export const jakartaDay = (date = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    dateStyle: "short",
  }).format(date);

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function tierTotal(tiers: Tier[], quantity: number) {
  const applicable = tiers
    .filter((tier) => tier.minimum <= quantity)
    .sort((a, b) => b.minimum - a.minimum)[0];
  return applicable ? applicable.price * quantity : null;
}

export const rupiah = (amount: number) => "Rp" + amount.toLocaleString("id-ID");

const shortDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Jakarta",
});

export const displayDate = (value: string | Date) =>
  shortDate.format(typeof value === "string" ? new Date(value) : value);

const longDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

/** "8 Januari 2027", untuk daftar Pesanan dan Penawaran. */
export const displayLongDate = (value: string | Date) =>
  longDate.format(typeof value === "string" ? new Date(value) : value);

const stateLabels: Record<string, string> = {
  NEW: "Pesanan masuk",
  DP: "Konfirmasi DP",
  RECEIVED: "Diterima",
  MATERIALS: "Bahan",
  SEWING: "Dikerjakan",
  QC: "QC",
  SHIPPED: "Dikirim",
  DONE: "Lunas",
  REJECTED: "Ditolak",
  OPEN: "Permintaan masuk",
  SENT: "Penawaran terkirim",
};

export const stateLabel = (state: string) => stateLabels[state] ?? state;

/**
 * Warna badge status: kuning = perlu dijawab vendor, merah = ditolak,
 * abu = selesai (lunas), biru = sedang berjalan.
 */
export const stateVariant = (state: string) =>
  state === "NEW" || state === "DP" || state === "OPEN"
    ? ("warning" as const)
    : state === "REJECTED"
      ? ("destructive" as const)
      : state === "DONE"
        ? ("outline" as const)
        : ("info" as const);
