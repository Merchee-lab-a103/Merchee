"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { sendVendorOrder, vendorSpecUrl } from "@/lib/api/endpoints";
import type { VendorOrder } from "@/lib/api/types";
import { downloadUrl } from "@/lib/files";
import { rupiah, shortDateTime } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { usePo } from "../po-context";

const itemsLine = (vo: VendorOrder) =>
  vo.items.map((i) => `${i.productName} ${i.qty}`).join(" · ");

/**
 * Alasan "Lanjut ke bayar vendor" belum bisa diklik; null kalau semua vendor
 * sudah menerima pesanan (vendor manual: sudah dikirim).
 */
export function payBlocker(
  data: { orders: VendorOrder[]; missingAssignment: boolean } | undefined,
) {
  if (!data) return "Memuat vendor…";
  if (data.missingAssignment) return "Isi vendor dan modal barang dulu";
  const vendors = data.orders.filter((v) => v.paymentScheme !== "ONLINE_STORE");
  if (vendors.some((v) => v.vendorStatus === "NOT_SENT"))
    return "Kirim pesanan ke semua vendor dulu";
  if (vendors.some((v) => v.vendorStatus === "REJECTED"))
    return "Ganti vendor yang menolak pesanan dulu";
  if (vendors.some((v) => v.vendorStatus === "WAITING"))
    return "Tunggu semua vendor menerima pesanan";
  return null;
}

/**
 * Rekap: kirim pesanan ke tiap vendor. Vendor Merchee menerima/menolak di
 * portalnya; PIC baru membayar di Bayar vendor setelah pesanan diterima.
 */
export function VendorSend({
  orders,
  readOnly,
  onChange,
}: {
  orders: VendorOrder[];
  readOnly: boolean;
  onChange: () => void;
}) {
  const { po, reload } = usePo();
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sent, setSent] = useState<{ vo: VendorOrder; at: string } | null>(
    null,
  );
  const vendors = orders.filter((v) => v.paymentScheme !== "ONLINE_STORE");
  const stores = orders.length - vendors.length;
  if (!vendors.length) return null;

  async function send(vo: VendorOrder) {
    if (sendingId) return;
    setSendingId(vo.id);
    try {
      const result = await sendVendorOrder(po.id, vo.id);
      // Vendor tanpa akun Merchee: rincian ukuran dikirim PIC sendiri lewat chat.
      if (!vo.vendorAccount) downloadUrl(vendorSpecUrl(po.id, vo.id));
      setSent({ vo, at: result.sentAt });
      onChange();
      // Status pembeli bisa naik ke "Dikirim ke vendor".
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.code === "VENDOR_ORDER_INCOMPLETE")
        toast.add({ title: e.message, type: "error" });
      else toastSaveFailed(() => send(vo));
    } finally {
      setSendingId(null);
    }
  }

  return (
    <section className="flex flex-col gap-2.5">
      <div>
        <h2 className="text-h6">Kirim ke vendor</h2>
        <p className="text-label text-foreground-secondary">
          Bayar vendor terbuka setelah vendor menerima pesanannya.
          {stores > 0 && ` Toko online (${stores}) dibeli di Bayar vendor.`}
        </p>
      </div>
      <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:items-start xl:grid-cols-1">
        {vendors.map((vo) => (
          <VendorCard
            key={vo.id}
            vo={vo}
            readOnly={readOnly}
            sending={sendingId === vo.id}
            disabled={!!sendingId}
            onSend={() => void send(vo)}
          />
        ))}
      </div>
      {sent && (
        <SentResult
          vo={sent.vo}
          at={sent.at}
          hasOther={vendors.some(
            (v) => v.vendorStatus === "NOT_SENT" && v.id !== sent.vo.id,
          )}
          onClose={() => setSent(null)}
        />
      )}
    </section>
  );
}

const statusBadge: Record<
  VendorOrder["vendorStatus"],
  { label: string; variant: "warning" | "info" | "destructive" }
> = {
  NOT_SENT: { label: "Belum dikirim", variant: "warning" },
  WAITING: { label: "Menunggu jawaban", variant: "warning" },
  ACCEPTED: { label: "Diterima", variant: "info" },
  REJECTED: { label: "Ditolak", variant: "destructive" },
};

function VendorCard({
  vo,
  readOnly,
  sending,
  disabled,
  onSend,
}: {
  vo: VendorOrder;
  readOnly: boolean;
  sending: boolean;
  disabled: boolean;
  onSend: () => void;
}) {
  const { po } = usePo();
  const badge = statusBadge[vo.vendorStatus];
  const noCost = vo.items.some((i) => i.costPerPiece <= 0);
  const rejectReason = vo.progress?.rejectReason;
  return (
    <div className="bg-card shadow-card flex flex-col gap-3 rounded-xl border p-4.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body-lg font-extrabold">{vo.vendorName}</p>
          <p className="text-label text-foreground-secondary">
            {vo.vendorSource && `${vo.vendorSource} · `}
            {itemsLine(vo)}
          </p>
        </div>
        <Badge variant={badge.variant} className="shrink-0">
          {vo.vendorStatus === "ACCEPTED" && <CheckIcon strokeWidth={3} />}
          {vo.vendorStatus === "ACCEPTED" && !vo.vendorAccount
            ? "Terkirim"
            : badge.label}
        </Badge>
      </div>

      {vo.vendorStatus === "NOT_SENT" ? (
        <>
          <div className="text-body-sm flex items-center justify-between gap-3">
            <span className="text-foreground-secondary">Total</span>
            <span className="text-body font-extrabold">
              {rupiah(vo.totalCost)}
            </span>
          </div>
          <p className="text-caption text-foreground-secondary">
            {noCost
              ? "Isi modal per pcs tiap barang dulu di halaman Keuangan."
              : vo.vendorAccount
                ? `Pesanan, rincian ukuran, dan file desain masuk ke akun Merchee ${vo.vendorName}.`
                : `Rincian ukuran terunduh, lalu kirim ke ${vo.vendorName} lewat chat.`}
          </p>
          {!readOnly && (
            <Button disabled={disabled || noCost} onClick={onSend}>
              {sending ? "Mengirim…" : "Kirim pesanan"}
            </Button>
          )}
        </>
      ) : vo.vendorStatus === "WAITING" ? (
        <p className="text-caption text-foreground-secondary">
          Dikirim {vo.sentAt && shortDateTime(vo.sentAt)}. Menunggu{" "}
          {vo.vendorName} menerima pesanan.
        </p>
      ) : vo.vendorStatus === "REJECTED" ? (
        <>
          <div className="bg-destructive-tint text-destructive text-body-sm flex flex-col gap-1 rounded-lg p-3.5">
            <p className="font-bold">{vo.vendorName} menolak pesanan ini.</p>
            {rejectReason && (
              <p className="wrap-break-word">Alasan: {rejectReason}</p>
            )}
          </div>
          {!readOnly &&
            vo.items.map(
              (i) =>
                i.productId && (
                  <Button
                    key={i.productId}
                    variant="outline"
                    nativeButton={false}
                    render={
                      <Link
                        href={`/dashboard/vendor?${new URLSearchParams({
                          po: po.id,
                          barang: i.productId,
                          jumlah: String(i.qty),
                        })}`}
                      />
                    }
                  >
                    Cari vendor lain untuk {i.productName}
                  </Button>
                ),
            )}
        </>
      ) : (
        <p className="text-caption text-foreground-secondary">
          {vo.vendorAccount
            ? `${vo.vendorName} menerima pesanan. Bayar ${vo.paymentScheme === "DP_50" ? "DP" : "pembayaran"}-nya di Bayar vendor.`
            : `Dikirim ${vo.sentAt ? shortDateTime(vo.sentAt) : ""}. Bayar di Bayar vendor setelah sepakat dengan vendor.`}
        </p>
      )}
    </div>
  );
}

/**
 * Hi-fi 31: layar hasil setelah pesanan dikirim ke vendor. Vendor berakun
 * Merchee menerima pesanan, rincian, dan desain di portalnya.
 */
function SentResult({
  vo,
  at,
  hasOther,
  onClose,
}: {
  vo: VendorOrder;
  at: string;
  hasOther: boolean;
  onClose: () => void;
}) {
  const { po } = usePo();
  const payment = vo.paymentScheme === "DP_50" ? "DP" : "pembayaran";
  const steps = [
    vo.vendorAccount && `Menunggu ${vo.vendorName} menerima pesanan`,
    `Bayar ${payment} di Bayar vendor`,
    "Produksi mulai",
  ].filter((step): step is string => Boolean(step));
  return (
    <div className="bg-background md:bg-foreground/50 fixed inset-0 z-50 flex flex-col md:items-center md:justify-center md:p-8">
      <div
        role="dialog"
        aria-modal
        aria-labelledby="sent-title"
        className="md:bg-card md:shadow-dialog flex flex-1 flex-col justify-center gap-4 overflow-y-auto px-4 py-6 md:w-108 md:flex-none md:rounded-2xl md:p-7"
      >
        <span className="bg-primary text-primary-foreground md:bg-accent md:text-primary flex size-13 items-center justify-center rounded-lg md:size-12 md:rounded-full">
          <CheckIcon className="size-6" strokeWidth={3} />
        </span>
        <h2 id="sent-title" className="text-h2 md:text-h4">
          Terkirim ke {vo.vendorName}
        </h2>
        <dl className="bg-card md:bg-muted text-body-sm flex flex-col gap-2 rounded-xl border p-3.5 md:border-0">
          {vo.items.map((i) => (
            <div key={i.productName} className="flex justify-between gap-3">
              <dt className="text-foreground-secondary">{i.productName}</dt>
              <dd className="font-bold">{i.qty} pcs</dd>
            </div>
          ))}
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-secondary">Rincian ukuran</dt>
            <dd className="font-bold">
              {vo.vendorAccount ? "Masuk ke akun vendor ✓" : "Terunduh ✓"}
            </dd>
          </div>
        </dl>
        <p className="text-label text-foreground-secondary">
          {vo.vendorAccount
            ? `Pesanan, rincian ukuran, dan file desain sudah masuk ke akun ${vo.vendorName} di Merchee. Setelah diterima, bayar ${payment}-nya di Bayar vendor.`
            : `Kirim file rincian ukuran yang baru terunduh ke ${vo.vendorName} lewat chat. Setelah sepakat, bayar ${payment}-nya di Bayar vendor.`}
        </p>
        <ol className="bg-card flex flex-col gap-3 rounded-xl border p-3.5 md:border-0 md:p-0">
          <li className="flex gap-3">
            <span className="bg-foreground text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full">
              <CheckIcon className="size-3.5" strokeWidth={3} />
            </span>
            <div>
              <p className="text-body-sm font-bold">Pesanan terkirim</p>
              <p className="text-caption text-foreground-secondary">
                {shortDateTime(at)}
              </p>
            </div>
          </li>
          {steps.map((step, i) => (
            <li key={step} className="flex gap-3">
              <span
                className={
                  i === 0
                    ? "border-primary bg-primary size-6 shrink-0 rounded-full border-2"
                    : "border-input bg-card size-6 shrink-0 rounded-full border-2"
                }
              />
              <p
                className={
                  i === 0
                    ? "text-body-sm font-bold"
                    : "text-body-sm text-foreground-secondary"
                }
              >
                {step}
              </p>
            </li>
          ))}
        </ol>
        <div className="bg-card flex gap-2.5 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:border-t max-md:px-4 max-md:pt-3 max-md:pb-4 md:border-t md:pt-4">
          <Button
            variant="outline"
            size="lg"
            onClick={onClose}
            className="flex-1"
          >
            {hasOther ? "Kirim ke vendor lain" : "Tutup"}
          </Button>
          {/* Vendor manual bisa langsung dibayar; vendor Merchee menunggu diterima dulu. */}
          {!vo.vendorAccount && (
            <Button
              size="lg"
              nativeButton={false}
              render={<Link href={`/dashboard/po/${po.id}/bayar-vendor`} />}
              className="flex-1"
            >
              Bayar vendor →
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
