"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { BottomBar } from "@/components/bottom-bar";
import { canOpenPhase } from "@/components/phase-steps";
import { LoadError } from "@/components/load-failed";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  listVendorOrders,
  payVendorDp,
  sendVendorOrder,
  vendorSpecUrl,
} from "@/lib/api/endpoints";
import type { VendorOrder } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { downloadUrl } from "@/lib/files";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { ClosedHeader } from "../closed-header";
import { usePo } from "../po-context";
import { isSettled, VendorPanel, type VendorDraft } from "./vendor-panel";

/**
 * Tahap 4 "Kirim & bayar vendor" (R4-1): bukti DP/bayar penuh tiap vendor
 * terkirim bersama pesanannya, dan pembelian toko online dicatat dengan struk.
 */
export function VendorPaymentPage() {
  const { po, reload } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;

  const vendors = useApi(`vendor-orders:${po.id}`, () =>
    listVendorOrders(po.id),
  );
  const [drafts, setDrafts] = useState<Record<string, VendorDraft>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);

  // Halaman ini untuk PO yang sudah ditutup.
  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  // PO Selesai: hanya baca (tanpa bayar, upload, dan ubah rekening).
  const readOnly = po.status === "COMPLETED";
  const vendorOrders = vendors.data?.orders ?? [];
  const settledCount = vendorOrders.filter(isSettled).length;
  const remaining = vendorOrders.length - settledCount;
  // Produksi terbuka setelah semua vendor dibayar, mengikuti tahap PO dari BE
  // (sama dengan stepper dan pengaman halaman Produksi).
  const productionOpen = canOpenPhase(po, 5);

  // Bukti sudah diunggah tapi belum dikirim: muat ulang atau tutup tab memunculkan
  // peringatan bawaan browser, karena isian hanya ada di state halaman ini.
  const unsent = Object.values(drafts).some((d) => d.proofUrl);
  useEffect(() => {
    if (!unsent) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsent]);

  function setDraft(id: string, draft: VendorDraft) {
    setDrafts((all) => ({ ...all, [id]: { ...all[id], ...draft } }));
  }

  async function pay(vo: VendorOrder) {
    const proofUrl = drafts[vo.id]?.proofUrl;
    if (!proofUrl || sendingId) return;
    setSendingId(vo.id);
    try {
      // Toko online: struk dicatat sekaligus; vendor: bukti DP/bayar penuh.
      if (vo.paymentScheme === "ONLINE_STORE")
        await sendVendorOrder(po.id, vo.id, { proofUrl });
      else await payVendorDp(po.id, vo.id, { proofUrl });
      const store = vo.paymentScheme === "ONLINE_STORE";
      const firstSend = vo.sendStatus !== "SENT";
      // Vendor tanpa akun Merchee: rincian ukuran dikirim PIC sendiri lewat chat.
      const spec = !store && !vo.vendorAccount && firstSend;
      if (spec) downloadUrl(vendorSpecUrl(po.id, vo.id));
      // Vendor terakhir beres: Produksi terbuka (R4-2).
      const lastOne =
        !productionOpen &&
        vendorOrders.every((v) => v.id === vo.id || isSettled(v));
      toast.add({
        title: lastOne
          ? "Semua vendor selesai. Produksi terbuka."
          : store
            ? `Pembelian di ${vo.vendorName} dicatat`
            : !vo.vendorAccount
              ? `Pembayaran ke ${vo.vendorName} dicatat`
              : firstSend
                ? `Pesanan terkirim ke ${vo.vendorName}`
                : `Bukti terkirim ulang ke ${vo.vendorName}`,
        description: spec
          ? `Rincian ukuran terunduh. Kirim ke ${vo.vendorName} lewat chat.`
          : undefined,
        type: "success",
      });
      setDrafts((all) => {
        const rest = { ...all };
        delete rest[vo.id];
        return rest;
      });
      vendors.reload();
      // Tahap PO bisa naik (semua vendor dibayar) dan membuka Produksi di stepper.
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.code === "VENDOR_ORDER_INCOMPLETE") {
        toast.add({ title: e.message, type: "error" });
        vendors.reload();
      } else toastSaveFailed(() => pay(vo));
    } finally {
      setSendingId(null);
    }
  }

  const nextButton = (className?: string) =>
    productionOpen ? (
      <Button
        size="lg"
        nativeButton={false}
        render={<Link href={`${base}/produksi`} />}
        className={className}
      >
        Lanjut ke produksi →
      </Button>
    ) : (
      <Button
        size="lg"
        disabled
        title="Kirim dan bayar semua vendor dulu"
        className={className}
      >
        Lanjut ke produksi →
      </Button>
    );
  const left = !productionOpen && vendors.data && remaining > 0 && (
    <p className="text-label text-foreground-secondary">
      {remaining} vendor lagi
    </p>
  );

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <ClosedHeader
        phase={4}
        meta={
          vendors.data &&
          `${settledCount} dari ${vendorOrders.length} vendor selesai`
        }
        actions={
          <div className="flex flex-col items-end gap-1.5">
            {nextButton("md:h-12")}
            {left}
          </div>
        }
        menu={
          <Button
            variant="outline"
            size="lg"
            nativeButton={false}
            render={<Link href={`${base}/rekap`} />}
          >
            Lihat rekap
          </Button>
        }
      />

      {vendors.error ? (
        <LoadError
          error={vendors.error}
          title="Vendor gagal dimuat"
          onRetry={vendors.reload}
        />
      ) : !vendors.data ? (
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-80 rounded-xl" />
          <Skeleton className="hidden h-40 rounded-xl md:block" />
        </div>
      ) : (
        <>
          {vendors.data.missingAssignment && !readOnly && (
            <p className="bg-warning-tint text-warning text-body-sm rounded-xl p-4 font-bold">
              Isi vendor dan modal barang di halaman Keuangan sebelum mengirim
              semua pesanan.
            </p>
          )}
          <VendorPanel
            readOnly={readOnly}
            vendorOrders={vendorOrders}
            drafts={drafts}
            onDraft={setDraft}
            sendingId={sendingId}
            onSend={pay}
          />
        </>
      )}

      <BottomBar>
        <div className="flex flex-col items-center gap-1.5">
          {left}
          {nextButton("w-full")}
        </div>
      </BottomBar>
    </div>
  );
}
