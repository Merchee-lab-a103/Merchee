// Aturan validasi PO, dipakai form dan pengecek tombol "Lanjut".
// Sebagian belum dicek backend, jadi API masih bisa menerima data yang melanggar.

import type { PaymentProvider } from "@/lib/api/types";
import { toLocalInput } from "@/lib/format";

/** Tanggal dalam format "YYYY-MM-DDTHH:mm" / "YYYY-MM-DD" (WIB). */
export type ScheduleForm = {
  order: string;
  sizeChange: string;
  distribution: string;
};

export const nowLocal = () => toLocalInput(new Date().toISOString());

/** Formatnya seragam, jadi cukup dibandingkan sebagai teks. Pembagian dibandingkan per hari. */
export function scheduleErrors(f: ScheduleForm, now: string) {
  const orderDay = f.order.slice(0, 10);
  const sizeDay = f.sizeChange.slice(0, 10);
  return {
    orderPast: !!f.order && f.order < now,
    sizePast: !!f.sizeChange && f.sizeChange < now,
    distributionPast: !!f.distribution && f.distribution < now.slice(0, 10),
    // Aturan "ganti ukuran ≤ batas pesan" sengaja tidak dipakai lagi,
    // tapi backend masih menolaknya.
    sizeAfterDistribution:
      !!f.distribution && !!f.sizeChange && sizeDay > f.distribution,
    distributionTooEarly:
      !!f.distribution &&
      ((!!f.order && f.distribution < orderDay) ||
        (!!f.sizeChange && f.distribution < sizeDay)),
  };
}

/**
 * Bank: 8–20 digit. E-wallet dan QRIS (nomor penanggung jawab): nomor HP 08/62, 10–14 digit.
 * Spasi dan "-" diabaikan, jadi "1234 567 890" tetap valid.
 */
export function checkAccountNumber(
  type: PaymentProvider["type"] | undefined,
  value: string,
) {
  if (!value.trim()) return null;
  const raw = value.replace(/[\s-]/g, "");
  if (type === "BANK" && !/^\d{8,20}$/.test(raw))
    return "Nomor rekening hanya boleh angka, 8–20 digit.";
  if (type === "EWALLET" && !isPhone(raw))
    return "Nomor e-wallet harus nomor HP yang diawali 08 atau 62, 10–14 digit.";
  if (type === "QRIS" && !isPhone(raw))
    return "Nomor penanggung jawab harus diawali 08 atau 62, 10–14 digit.";
  return null;
}

/** Atas nama harus berisi huruf (angka boleh, mis. "Panitia COMPFEST 18"). */
export function checkAccountName(value: string) {
  return /\p{L}/u.test(value) ? null : "Atas nama harus berisi huruf.";
}

/** Nomor HP Indonesia: diawali 08 atau 62, total 10–14 digit. */
function isPhone(raw: string) {
  return /^(08|62)\d{8,12}$/.test(raw);
}

/** Nomor WhatsApp HR. Spasi, "-", dan "+" diabaikan, jadi "+62 812-4471-9026" tetap valid. */
export function checkWhatsapp(value: string) {
  if (!value.trim()) return null;
  return isPhone(value.replace(/[\s+-]/g, ""))
    ? null
    : "Nomor WhatsApp harus diawali 08 atau 62, 10–14 digit.";
}

/** Link gambar QR untuk QRIS: wajib, dan harus berupa link http(s). */
export function checkQrUrl(value: string) {
  if (!value.trim()) return "Link gambar QR wajib diisi.";
  return /^https?:\/\/\S+$/.test(value.trim())
    ? null
    : "Link harus diawali http:// atau https://.";
}
