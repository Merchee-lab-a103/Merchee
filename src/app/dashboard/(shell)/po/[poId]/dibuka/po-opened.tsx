"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, MessageCircleIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { publicPoUrl, shortDateTime, waLink } from "@/lib/format";

import { usePo } from "../po-context";

export function PoOpened() {
  const { po, loading } = usePo();
  const router = useRouter();
  const publicUrl = publicPoUrl(po.publicSlug);
  const shownUrl = publicUrl.replace(/^https?:\/\//, "");
  const buyerHref = `/po/${po.publicSlug}`;
  // Template pesan belum ada, sementara nama PO + link.
  const waHref = waLink("", `${po.title}\n${publicUrl}`);
  const monitor = (
    <Button
      size="lg"
      nativeButton={false}
      render={<Link href={`/dashboard/po/${po.id}/pesanan`} />}
      className="w-full md:h-12.5 md:w-auto md:flex-1"
    >
      Pantau pesanan →
    </Button>
  );

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.add({ title: "Link berhasil disalin", type: "success" });
    } catch {
      toast.add({ title: "Link gagal disalin", type: "error" });
    }
  }

  // Tunggu data terbaru: tepat setelah publish, status di layar masih Draf.
  useEffect(() => {
    if (!loading && po.status === "DRAFT")
      router.replace(`/dashboard/po/${po.id}/vendor`);
  }, [loading, po.status, po.id, router]);

  return (
    <div className="flex flex-1 flex-col">
      {/* Latar desktop di balik pop-up */}
      <div aria-hidden className="hidden flex-col gap-5.5 md:flex">
        <h1 className="text-h1">{po.title}</h1>
        <div className="bg-input/60 h-9 w-105 rounded-full" />
        <div className="bg-card/40 h-105 rounded-2xl border" />
      </div>

      <div className="md:bg-foreground/50 flex flex-1 flex-col justify-center pb-24 md:fixed md:inset-0 md:z-40 md:items-center md:p-8">
        <div
          role="dialog"
          aria-labelledby="po-opened-title"
          className="md:bg-card md:shadow-dialog flex flex-col gap-4 md:w-130 md:gap-5 md:rounded-2xl md:p-8"
        >
          <span className="bg-primary text-primary-foreground md:bg-accent md:text-primary flex size-13 items-center justify-center rounded-lg md:size-14 md:rounded-full">
            <CheckIcon className="size-6" strokeWidth={3} />
          </span>
          <div className="flex flex-col gap-2.5">
            <h1
              id="po-opened-title"
              className="text-h2 md:text-[30px] md:leading-9"
            >
              PO sudah dibuka
            </h1>
            <p className="text-body-lg text-foreground-secondary md:text-body">
              Bagikan link ini ke{" "}
              {po.targetType === "GENERAL" ? "calon pembeli" : "grup staff"}. PO
              tutup otomatis{" "}
              {po.orderDeadline && (
                <b className="text-foreground">
                  {shortDateTime(po.orderDeadline)}
                </b>
              )}
              .
            </p>
          </div>

          {/* Lokasi boleh menyusul, tapi wajib sebelum barang dicatat datang. */}
          {!po.schedule.distributionLocation?.trim() && (
            <p className="bg-warning-tint text-warning text-body-sm rounded-lg p-3.5">
              Lokasi pembagian belum diisi. Isi sebelum barang datang supaya
              pembeli tahu tempat mengambilnya.
            </p>
          )}

          {po.status === "OPEN" && (
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={`/dashboard/po/${po.id}/bidang`} />}
            >
              {po.targetType === "GENERAL"
                ? "Atur tanggal & lokasi"
                : "Atur bidang"}
            </Button>
          )}

          <div className="bg-card flex flex-col gap-3 rounded-xl border p-3.5 md:contents">
            <div className="bg-muted md:border-primary flex items-center gap-2 rounded-lg p-1.5 pl-3.5 md:border md:pl-4">
              <span className="text-body min-w-0 flex-1 truncate font-bold">
                {shownUrl}
              </span>
              <Button
                size="md"
                className="md:bg-foreground md:shadow-none"
                onClick={copyLink}
              >
                Salin link
              </Button>
            </div>
            <Button
              variant="outline"
              size="lg"
              nativeButton={false}
              render={<a href={waHref} target="_blank" rel="noreferrer" />}
              className="w-full"
            >
              <MessageCircleIcon className="hidden size-4.5 md:block" />
              Bagikan ke WhatsApp
            </Button>
            <Button
              variant="link"
              nativeButton={false}
              render={<Link href={buyerHref} target="_blank" />}
              className="text-body-sm h-10! md:hidden"
            >
              Lihat sebagai pembeli
            </Button>
          </div>

          <div className="hidden gap-2.5 border-t pt-4.5 md:flex">
            <Button
              variant="outline"
              size="lg"
              nativeButton={false}
              render={<Link href={buyerHref} target="_blank" />}
              className="h-12.5 flex-1"
            >
              Lihat sebagai pembeli
            </Button>
            {monitor}
          </div>
        </div>
      </div>

      <BottomBar>{monitor}</BottomBar>
    </div>
  );
}
