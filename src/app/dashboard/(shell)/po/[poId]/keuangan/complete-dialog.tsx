"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { StarIcon } from "lucide-react";

import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  completePo,
  listVendorOrders,
  reviewVendorOrder,
} from "@/lib/api/endpoints";
import type { Finance, VendorOrder } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";

import { usePo } from "../po-context";

/** Daftar pembayaran yang belum beres, dalam kalimat untuk PIC. */
function outstandingLines({
  buyers,
  vendors,
  missingVendors,
}: Finance["outstandingPayments"]) {
  return [
    buyers.unpaid > 0 && `${buyers.unpaid} pembeli belum bayar`,
    buyers.pendingVerification > 0 &&
      `${buyers.pendingVerification} bukti bayar belum dicek`,
    buyers.rejected > 0 && `${buyers.rejected} bukti bayar ditolak`,
    vendors.length > 0 &&
      `${vendors.length} vendor belum lunas: ${vendors.map((v) => v.vendorName).join(", ")}`,
    missingVendors.length > 0 &&
      `${missingVendors.length} vendor belum dikirim dari Rekap: ${missingVendors.join(", ")}`,
  ].filter((line): line is string => Boolean(line));
}

type Rating = { stars: number; review: string };

/**
 * Konfirmasi "Selesaikan PO". Aturannya mengikuti BE: barang tanpa modal dan vendor
 * yang belum lunas memblokir; pembayaran pembeli yang belum beres boleh, tapi
 * dikonfirmasi dulu. Kalau ada vendor yang
 * dipakai (selain toko online), PIC diminta memberi ulasan dulu (hi-fi 40) dan boleh
 * melewatinya.
 */
export function CompletePoDialog({
  open,
  onOpenChange,
  finance,
  onStale,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finance: Finance;
  /** Data keuangan di layar sudah tidak sama dengan server; muat ulang. */
  onStale: () => void;
}) {
  const { po, reload } = usePo();
  const router = useRouter();
  const desktop = useIsDesktop();
  const [saving, setSaving] = useState(false);
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const vendors = useApi(`vendor-orders:${po.id}`, () =>
    listVendorOrders(po.id),
  );
  const missingCosts = finance.missingCosts.length > 0;
  // Sama dengan BE: setelah PO selesai, vendor tidak bisa dibayar lagi.
  const unpaid =
    vendors.data?.orders.filter(
      (v) =>
        v.sendStatus === "SENT" &&
        v.vendorStatus !== "REJECTED" &&
        v.paymentStatus !== "PAID",
    ) ?? [];
  const blocked = missingCosts || unpaid.length > 0;
  const outstanding = outstandingLines(finance.outstandingPayments);
  // Kalau vendor gagal dimuat, ulasan dilewati; vendor belum lunas tetap ditolak BE.
  const loading = !missingCosts && !vendors.data && !vendors.error;
  const toReview = blocked
    ? []
    : (vendors.data?.orders.filter(
        (v) =>
          v.paymentScheme !== "ONLINE_STORE" && v.vendorStatus === "ACCEPTED",
      ) ?? []);
  const asking = toReview.length > 0;

  function rate(id: string, change: Partial<Rating>) {
    setRatings((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? { stars: 0, review: "" }), ...change },
    }));
  }

  async function complete(withReviews: boolean) {
    setSaving(true);
    try {
      if (withReviews)
        await Promise.all(
          toReview.flatMap((v) => {
            const r = ratings[v.id];
            return r?.stars
              ? reviewVendorOrder(po.id, v.id, {
                  stars: r.stars,
                  review: r.review.trim() || undefined,
                })
              : [];
          }),
        );
      await completePo(po.id, outstanding.length > 0);
      reload();
      router.push(`/dashboard/po/${po.id}/selesai`);
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && e.status === 401) return;
      if (
        e instanceof ApiError &&
        (e.code === "PO_COSTS_MISSING" ||
          e.code === "VENDOR_UNPAID" ||
          e.code === "COMPLETION_CONFIRMATION_REQUIRED")
      ) {
        toast.add({
          title: "Data keuangan berubah",
          description: "Cek lagi sebelum menyelesaikan PO.",
          type: "error",
        });
        onStale();
        vendors.reload();
      } else toastSaveFailed(() => complete(withReviews));
    }
  }

  const warning = blocked ? (
    <>
      {missingCosts && (
        <div className="bg-destructive-tint text-destructive flex flex-col gap-1 rounded-lg p-3.5">
          <p className="text-body-sm font-extrabold">
            Modal per pcs belum diisi
          </p>
          <p className="text-label">
            {finance.missingCosts.map((p) => p.name).join(", ")}. Isi dulu di
            halaman Keuangan sebelum menyelesaikan PO.
          </p>
        </div>
      )}
      {unpaid.length > 0 && (
        <div className="bg-destructive-tint text-destructive flex flex-col gap-1 rounded-lg p-3.5">
          <p className="text-body-sm font-extrabold">Vendor belum lunas</p>
          <p className="text-label">
            {unpaid.map((v) => v.vendorName).join(", ")}. Lunasi dulu sebelum
            menyelesaikan PO, karena setelah selesai vendor tidak bisa dibayar
            lagi.
          </p>
        </div>
      )}
    </>
  ) : (
    outstanding.length > 0 && (
      <div className="bg-warning-tint text-warning flex flex-col gap-1.5 rounded-lg p-3.5">
        <p className="text-body-sm font-extrabold">
          Masih ada pembayaran yang belum beres
        </p>
        <ul className="text-label list-disc pl-4">
          {outstanding.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    )
  );

  if (asking)
    return (
      <ResponsiveSheet
        open={open}
        onOpenChange={onOpenChange}
        showClose={false}
        className="sm:max-w-145"
        title="Gimana vendornya?"
        description="Bantu PIC lain memilih vendor."
      >
        {warning}
        <ul className="flex flex-col gap-3">
          {toReview.map((v) => (
            <VendorReviewCard
              key={v.id}
              vendor={v}
              rating={ratings[v.id]}
              disabled={saving}
              onChange={(change) => rate(v.id, change)}
            />
          ))}
        </ul>
        <div className="flex gap-2.5 max-md:flex-col-reverse max-md:gap-1">
          <Button
            variant={desktop ? "outline" : "link"}
            size="lg"
            disabled={saving}
            onClick={() => complete(false)}
            className="max-md:self-center md:flex-1"
          >
            Lewati
          </Button>
          <Button
            size="lg"
            disabled={saving}
            onClick={() => complete(true)}
            className="md:flex-2"
          >
            Kirim ulasan & selesaikan PO
          </Button>
        </div>
      </ResponsiveSheet>
    );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      showClose={false}
      className="sm:max-w-108"
      title="Selesaikan PO?"
      description="Status PO jadi Selesai dan semua halaman PO ini hanya bisa dibaca."
    >
      {loading ? <Skeleton className="h-18 rounded-lg" /> : warning}
      <div className="flex gap-2.5 max-md:flex-col-reverse">
        <Button
          variant="outline"
          size="lg"
          disabled={saving}
          onClick={() => onOpenChange(false)}
          className="flex-1"
        >
          Batal
        </Button>
        <Button
          size="lg"
          disabled={saving || blocked || loading}
          onClick={() => complete(false)}
          className="flex-1"
        >
          {outstanding.length && !blocked
            ? "Tetap selesaikan"
            : "Selesaikan PO"}
        </Button>
      </div>
    </ResponsiveSheet>
  );
}

/** Satu vendor di pop-up ulasan: nama & barangnya, bintang 1–5, ulasan singkat. */
function VendorReviewCard({
  vendor,
  rating,
  disabled,
  onChange,
}: {
  vendor: VendorOrder;
  rating: Rating | undefined;
  disabled: boolean;
  onChange: (change: Partial<Rating>) => void;
}) {
  const stars = rating?.stars ?? 0;
  return (
    <li className="flex flex-col gap-3 rounded-xl border p-3.5">
      <div className="flex gap-2.5 max-md:flex-col md:items-start md:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-body-sm font-extrabold">{vendor.vendorName}</p>
          <p className="text-caption text-foreground-secondary">
            {vendor.items
              .map((item) => `${item.productName} ${item.qty}`)
              .join(" · ")}
          </p>
        </div>
        <div
          role="group"
          aria-label={`Bintang untuk ${vendor.vendorName}`}
          className="flex shrink-0 gap-1"
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              disabled={disabled}
              aria-label={`${n} bintang`}
              aria-pressed={n === stars}
              // Klik bintang yang sama lagi untuk mengosongkan (vendor dilewati).
              onClick={() => onChange({ stars: n === stars ? 0 : n })}
              className="focus-visible:ring-ring rounded-sm p-0.5 outline-none focus-visible:ring-3 disabled:opacity-50"
            >
              <StarIcon
                aria-hidden
                className={cn(
                  "size-7 md:size-6",
                  n <= stars ? "fill-rating text-rating" : "text-input",
                )}
              />
            </button>
          ))}
        </div>
      </div>
      <Textarea
        value={rating?.review ?? ""}
        onChange={(e) => onChange({ review: e.target.value })}
        disabled={disabled}
        maxLength={500}
        aria-label={`Ulasan untuk ${vendor.vendorName}`}
        placeholder="Ceritakan singkat (opsional)"
      />
    </li>
  );
}
