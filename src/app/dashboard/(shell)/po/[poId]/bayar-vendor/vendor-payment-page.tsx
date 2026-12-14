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
import {
  isReady,
  VendorPanel,
  withDraft,
  type VendorDraft,
} from "./vendor-panel";

/**
 * Tahap 4 "Bayar vendor": bukti DP/bayar penuh tiap vendor terkirim bersama
 * pesanannya, dan pembelian toko online dicatat dengan struk.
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
  // Vendor pertama yang bisa dibayar tampil terbuka penuh.
  const next = vendorOrders.find((v) => v.payable);
  const paidCount = vendorOrders.filter(
    (v) => v.paymentStatus !== "UNPAID",
  ).length;

  function setDraft(id: string, draft: VendorDraft) {
    setDrafts((all) => ({ ...all, [id]: { ...all[id], ...draft } }));
  }

  async function pay(vo: VendorOrder) {
    if (!isReady(vo, drafts[vo.id]) || sendingId) return;
    const { bankAccount, proofUrl } = withDraft(vo, drafts[vo.id]);
    setSendingId(vo.id);
    try {
      // Toko online: struk dicatat sekaligus; vendor: bukti DP/bayar penuh.
      if (vo.paymentScheme === "ONLINE_STORE")
        await sendVendorOrder(po.id, vo.id, { proofUrl: proofUrl! });
      else
        await payVendorDp(po.id, vo.id, {
          bankAccount: bankAccount ?? undefined,
          proofUrl: proofUrl!,
        });
      // Vendor tanpa akun Merchee: rincian ukuran dikirim PIC sendiri lewat chat.
      const spec =
        vo.paymentScheme !== "ONLINE_STORE" &&
        !vo.vendorAccount &&
        vo.sendStatus !== "SENT";
      if (spec) downloadUrl(vendorSpecUrl(po.id, vo.id));
      toast.add({
        title:
          vo.paymentScheme === "ONLINE_STORE"
            ? `Pembelian di ${vo.vendorName} dicatat`
            : vo.vendorAccount
              ? `Pesanan dan bukti terkirim ke ${vo.vendorName}`
              : `Pembayaran ke ${vo.vendorName} dicatat`,
        description: spec
          ? `Rincian ukuran terunduh. Kirim ke ${vo.vendorName} lewat chat.`
          : vo.vendorAccount && vo.paymentScheme !== "ONLINE_STORE"
            ? "Menunggu vendor mengonfirmasi pembayarannya."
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

  // Produksi terbuka setelah semua vendor dibayar (sama dengan aturan stepper).
  const productionOpen =
    canOpenPhase(po, 5) ||
    (vendorOrders.length > 0 && paidCount === vendorOrders.length);
  const nextButton = (className?: string) =>
    productionOpen ? (
      <Button
        size="lg"
        nativeButton={false}
        render={<Link href={`${base}/produksi`} />}
        className={className}
      >
        Lanjut ke pantau produksi →
      </Button>
    ) : (
      <Button
        size="lg"
        disabled
        title="Bayar semua vendor dulu"
        className={className}
      >
        Lanjut ke pantau produksi →
      </Button>
    );

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <ClosedHeader
        phase={4}
        meta={
          vendors.data &&
          `${paidCount} dari ${vendorOrders.length} vendor dibayar`
        }
        actions={nextButton("md:h-12")}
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
        <VendorPanel
          readOnly={readOnly}
          vendorOrders={vendorOrders}
          nextId={readOnly ? undefined : next?.id}
          drafts={drafts}
          onDraft={setDraft}
          sendingId={sendingId}
          onSend={pay}
        />
      )}

      <BottomBar>{nextButton("w-full")}</BottomBar>
    </div>
  );
}
