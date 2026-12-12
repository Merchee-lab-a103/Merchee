"use client";

import { MessageCircleIcon, StarIcon } from "lucide-react";

import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listVendorReviews } from "@/lib/api/endpoints";
import { useApi } from "@/lib/api/use-api";
import { copyText } from "@/lib/copy-text";
import { shortDate, waLink } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Daftar ulasan PIC untuk satu vendor, dibuka dari "N ulasan". */
export function ReviewsSheet({
  vendor,
  onClose,
}: {
  vendor: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const { data, error, reload } = useApi(
    vendor && `vendor-reviews:${vendor.id}`,
    () => listVendorReviews(vendor!.id),
  );
  return (
    <ResponsiveSheet
      open={vendor !== null}
      onOpenChange={(open) => !open && onClose()}
      title={`Ulasan ${vendor?.name ?? ""}`}
      description="Dari PIC yang pernah memakai vendor ini."
    >
      {error ? (
        <div className="flex flex-col items-start gap-2.5">
          <p className="text-body-sm text-destructive">Ulasan gagal dimuat.</p>
          <Button variant="outline" size="sm" onClick={reload}>
            Coba lagi
          </Button>
        </div>
      ) : !data ? (
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-18 rounded-lg" />
          <Skeleton className="h-18 rounded-lg" />
        </div>
      ) : (
        <ul className="flex flex-col divide-y">
          {data.reviews.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 py-3 first:pt-0">
              <span
                className="flex gap-0.5"
                aria-label={`${r.stars} dari 5 bintang`}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <StarIcon
                    key={n}
                    aria-hidden
                    className={cn(
                      "size-4",
                      n <= r.stars ? "fill-rating text-rating" : "text-input",
                    )}
                  />
                ))}
              </span>
              <p className="text-body-sm">
                {r.review?.trim() || (
                  <span className="text-muted-foreground">Tanpa komentar</span>
                )}
              </p>
              <span className="text-caption text-foreground-secondary">
                {r.poTitle} · {shortDate(r.createdAt, true)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </ResponsiveSheet>
  );
}

/** Link daftar vendor untuk dibagikan PIC ke vendor yang belum ada di Merchee. */
export function InviteSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Undang vendor sendiri"
      description="Kirim link ini ke vendor. Setelah daftar dan mengisi ketersediaan, vendor muncul di daftar ini dan bisa diminta penawaran."
    >
      {open && <InviteLink />}
    </ResponsiveSheet>
  );
}

function InviteLink() {
  // Hanya dirender saat terbuka di browser, jadi `location` sudah ada.
  const url = `${location.origin}/vendor/daftar`;
  const text = `Halo! Daftar jadi vendor di Merchee supaya bisa menerima permintaan penawaran merch dari kami: ${url}`;
  return (
    <div className="flex flex-col gap-3">
      <div className="bg-muted flex items-center gap-2 rounded-lg p-1.5 pl-3.5">
        <span className="text-body min-w-0 flex-1 truncate font-bold">
          {url.replace(/^https?:\/\//, "")}
        </span>
        <Button size="md" onClick={() => void copyText(url, "Link disalin")}>
          Salin link
        </Button>
      </div>
      <Button
        variant="outline"
        size="lg"
        nativeButton={false}
        render={<a href={waLink("", text)} target="_blank" rel="noreferrer" />}
      >
        <MessageCircleIcon className="size-4.5" />
        Kirim lewat WhatsApp
      </Button>
    </div>
  );
}
