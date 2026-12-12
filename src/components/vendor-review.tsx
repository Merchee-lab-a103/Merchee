"use client";

import { useState } from "react";
import { StarIcon } from "lucide-react";

import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { listVendorOrders, reviewVendorOrder } from "@/lib/api/endpoints";
import type { VendorOrder } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";

export type Rating = { stars: number; review: string };

/** Vendor yang bisa diulas: sudah menerima pesanan, bukan toko online. */
export const reviewable = (v: VendorOrder) =>
  v.paymentScheme !== "ONLINE_STORE" && v.vendorStatus === "ACCEPTED";

/** Isian bintang/ulasan per vendor di pop-up "Gimana vendornya?". */
export function useRatings() {
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  function rate(id: string, change: Partial<Rating>) {
    setRatings((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? { stars: 0, review: "" }), ...change },
    }));
  }
  return [ratings, rate] as const;
}

/** Simpan ulasan vendor yang diberi bintang; vendor tanpa bintang dilewati. */
export function sendReviews(
  poId: string,
  vendors: VendorOrder[],
  ratings: Record<string, Rating>,
) {
  return Promise.all(
    vendors.flatMap((v) => {
      const r = ratings[v.id];
      return r?.stars
        ? reviewVendorOrder(poId, v.id, {
            stars: r.stars,
            review: r.review.trim() || undefined,
          })
        : [];
    }),
  );
}

/**
 * Ajakan memberi ulasan untuk PO yang sudah Selesai, kalau tadi PIC menekan
 * "Lewati" (atau ada vendor yang tidak diberi bintang). Hilang sendiri kalau semua
 * vendor sudah diulas. Dipakai di Keuangan dan layar ringkasan PO selesai.
 */
export function VendorReviewPrompt({
  poId,
  className,
}: {
  poId: string;
  className?: string;
}) {
  const desktop = useIsDesktop();
  const vendors = useApi(`vendor-orders:${poId}`, () => listVendorOrders(poId));
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ratings, rate] = useRatings();
  const pending =
    vendors.data?.orders.filter((v) => reviewable(v) && !v.reviewed) ?? [];
  const rated = pending.some((v) => ratings[v.id]?.stars);
  if (!pending.length) return null;

  async function submit() {
    setSaving(true);
    try {
      await sendReviews(poId, pending, ratings);
      toast.add({ title: "Ulasan terkirim. Terima kasih!", type: "success" });
      setOpen(false);
      vendors.reload();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toastSaveFailed(submit);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className={cn(
          "bg-accent flex items-center justify-between gap-3 rounded-xl p-4 max-md:flex-col max-md:items-start",
          className,
        )}
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-body-sm font-extrabold">Gimana vendornya?</p>
          <p className="text-label text-foreground-secondary">
            {pending.length} vendor belum diulas. Ulasanmu membantu PIC lain
            memilih vendor.
          </p>
        </div>
        <Button size="md" onClick={() => setOpen(true)} className="shrink-0">
          Beri ulasan
        </Button>
      </div>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        showClose={false}
        className="sm:max-w-145"
        title="Gimana vendornya?"
        description="Bantu PIC lain memilih vendor."
      >
        <ul className="flex flex-col gap-3">
          {pending.map((v) => (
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
            onClick={() => setOpen(false)}
            className="max-md:self-center md:flex-1"
          >
            Nanti saja
          </Button>
          <Button
            size="lg"
            disabled={saving || !rated}
            onClick={submit}
            className="md:flex-2"
          >
            {saving ? "Mengirim…" : "Kirim ulasan"}
          </Button>
        </div>
      </ResponsiveSheet>
    </>
  );
}

/** Satu vendor di pop-up ulasan: nama & barangnya, bintang 1–5, ulasan singkat. */
export function VendorReviewCard({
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
