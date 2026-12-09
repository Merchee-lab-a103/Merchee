"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { canOpenPhase } from "@/components/phase-steps";
import { LoadError } from "@/components/load-failed";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  listVendorOrders,
  sendVendorOrder,
  vendorSpecUrl,
} from "@/lib/api/endpoints";
import type { VendorOrder } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { downloadUrl } from "@/lib/files";
import { rupiah, shortDateTime } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { ClosedHeader } from "../closed-header";
import { usePo } from "../po-context";
import {
  isReady,
  VendorPanel,
  withDraft,
  type VendorDraft,
} from "./vendor-panel";

/** Tahap 4 "Bayar vendor": bayar DP/lunas tiap vendor lalu kirim pesanannya. */
export function VendorPaymentPage() {
  const { po, reload } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;

  const vendors = useApi(`vendor-orders:${po.id}`, () =>
    listVendorOrders(po.id),
  );
  const [drafts, setDrafts] = useState<Record<string, VendorDraft>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sent, setSent] = useState<{ vo: VendorOrder; at: string } | null>(
    null,
  );

  // Halaman ini untuk PO yang sudah ditutup.
  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  // PO Selesai: hanya baca (tanpa kirim, upload, dan ubah rekening).
  const readOnly = po.status === "COMPLETED";
  const vendorOrders = vendors.data?.orders ?? [];
  // Vendor pertama yang belum dikirim tampil terbuka penuh.
  const next = vendorOrders.find(
    (v) => v.sendStatus === "NOT_SENT" && v.paymentScheme !== "ONLINE_STORE",
  );
  const sentCount = vendorOrders.filter((v) => v.sendStatus === "SENT").length;

  function setDraft(id: string, draft: VendorDraft) {
    setDrafts((all) => ({ ...all, [id]: { ...all[id], ...draft } }));
  }

  async function send(vo: VendorOrder) {
    if (!isReady(vo, drafts[vo.id]) || sendingId) return;
    const { bankAccount, proofUrl } = withDraft(vo, drafts[vo.id]);
    setSendingId(vo.id);
    try {
      const result = await sendVendorOrder(po.id, vo.id, {
        bankAccount: bankAccount ?? undefined,
        proofUrl: proofUrl!,
      });
      if (vo.paymentScheme === "ONLINE_STORE")
        toast.add({
          title: `Pembelian di ${vo.vendorName} dicatat`,
          type: "success",
        });
      else {
        // Sprint 1: vendor belum punya akun, rincian ukuran dikirim PIC sendiri.
        downloadUrl(vendorSpecUrl(po.id, vo.id));
        setSent({ vo, at: result.sentAt });
      }
      vendors.reload();
      // Tahap PO bisa naik (semua vendor terkirim) dan membuka Produksi di stepper.
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.code === "VENDOR_ORDER_INCOMPLETE")
        toast.add({
          title: "Lengkapi rekening dan bukti bayar dulu",
          type: "error",
        });
      else toastSaveFailed(() => send(vo));
    } finally {
      setSendingId(null);
    }
  }

  // Produksi terbuka setelah semua vendor terkirim (sama dengan aturan stepper).
  const productionOpen =
    canOpenPhase(po, 5) ||
    (vendorOrders.length > 0 && sentCount === vendorOrders.length);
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
        title="Kirim pesanan ke semua vendor dulu"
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
          `${sentCount} dari ${vendorOrders.length} vendor terkirim`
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

      {vendors.data?.missingAssignment && (
        <p className="bg-warning-tint text-warning text-body-sm rounded-xl p-4 font-bold">
          Isi vendor dan modal barang di halaman Keuangan sebelum mengirim semua
          pesanan.
        </p>
      )}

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
          onSend={send}
        />
      )}

      <BottomBar>{nextButton("w-full")}</BottomBar>

      {sent && (
        <SentResult
          vo={sent.vo}
          at={sent.at}
          hasOther={vendorOrders.some(
            (v) => v.sendStatus === "NOT_SENT" && v.id !== sent.vo.id,
          )}
          onClose={() => setSent(null)}
        />
      )}
    </div>
  );
}

/** Hi-fi 31: layar hasil setelah pesanan dikirim ke vendor (versi Sprint 1). */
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
  const proof = vo.paymentScheme === "DP_50" ? "bukti DP" : "bukti bayar";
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
            <dd className="font-bold">Terunduh ✓</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-secondary capitalize">{proof}</dt>
            <dd className="font-bold">{rupiah(vo.payNowAmount)} ✓</dd>
          </div>
        </dl>
        <p className="text-label text-foreground-secondary">
          Kirim file rincian ukuran yang baru terunduh ke {vo.vendorName} lewat
          chat.
        </p>
        {/* Sprint 1: langkah "Menunggu vendor konfirmasi DP" belum ada. */}
        <ol className="bg-card flex flex-col gap-3 rounded-xl border p-3.5 md:border-0 md:p-0">
          <li className="flex gap-3">
            <span className="bg-foreground text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full">
              <CheckIcon className="size-3.5" strokeWidth={3} />
            </span>
            <div>
              <p className="text-body-sm font-bold">
                Pesanan dan {proof} terkirim
              </p>
              <p className="text-caption text-foreground-secondary">
                {shortDateTime(at)}
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="border-input bg-card size-6 shrink-0 rounded-full border-2" />
            <p className="text-body-sm text-foreground-secondary">
              Produksi mulai
            </p>
          </li>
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
          {/* Halaman Produksi baru berupa tempat (isi menyusul di Sprint 2). */}
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href={`/dashboard/po/${po.id}/produksi`} />}
            className="flex-1"
          >
            Pantau produksi →
          </Button>
        </div>
      </div>
    </div>
  );
}
