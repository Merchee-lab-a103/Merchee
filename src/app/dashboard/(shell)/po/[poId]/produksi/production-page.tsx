"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { BottomBar } from "@/components/bottom-bar";
import { LoadError } from "@/components/load-failed";
import { canOpenPhase } from "@/components/phase-steps";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { getProduction, startProduction } from "@/lib/api/endpoints";
import { useApi } from "@/lib/api/use-api";
import { shortDate } from "@/lib/format";

import { ClosedHeader } from "../closed-header";
import { usePo } from "../po-context";
import { ArrivalDialog } from "./arrival-dialog";
import {
  arrivedAll,
  ProductionCard,
  vendorRows,
  type ProductionVendor,
} from "./vendor-progress";

/** Vendor Merchee: tahap produksinya tercatat dari portal vendor. */
const isMerchee = (v: ProductionVendor) =>
  v.vendorAccount && v.paymentScheme !== "ONLINE_STORE";

/**
 * Tahap 5 "Produksi": satu kartu per vendor dan toko, dibagi Vendor
 * Merchee dan Non-Merchee. Yang barangnya belum lengkap di atas.
 */
export function ProductionPage() {
  const { po, reload } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;
  const enabled = po.status === "CLOSED" || po.status === "COMPLETED";
  const readOnly = po.status === "COMPLETED";
  const production = useApi(enabled ? `production:${po.id}` : null, () =>
    getProduction(po.id),
  );
  // Kartu vendor yang sedang dicatat barang datangnya.
  const [recordingId, setRecordingId] = useState<string | null>(null);

  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  // Desain tidak punya tombol "Mulai produksi". Dengan vendor Merchee, produksi
  // (dan status pembeli Diproduksi) mulai saat vendor menerima pesanan. Tanpa
  // vendor Merchee, produksi tercatat mulai begitu halaman ini dibuka.
  const data = production.data;
  const needsStart =
    !readOnly &&
    !!data &&
    !data.productionStartedAt &&
    data.allVendorsSent &&
    !data.vendorOrders.some((v) => v.progress);
  const reloadProduction = production.reload;
  useEffect(() => {
    if (!needsStart) return;
    startProduction(po.id)
      .then(() => {
        reloadProduction();
        reload();
      })
      .catch(() => undefined);
  }, [needsStart, po.id, reloadProduction, reload]);

  const rows = data?.arrivalChecklist ?? [];
  const vendors = data?.vendorOrders ?? [];
  // sort bawaan stabil: urutan nama di tiap kelompok tetap.
  const sorted = [...vendors].sort(
    (a, b) => Number(arrivedAll(a, rows)) - Number(arrivedAll(b, rows)),
  );
  const sections = [
    { title: "Vendor Merchee", list: sorted.filter(isMerchee) },
    { title: "Non-Merchee", list: sorted.filter((v) => !isMerchee(v)) },
  ].filter((section) => section.list.length);
  const arrivedCount = vendors.filter((v) => arrivedAll(v, rows)).length;
  const remaining = vendors.length - arrivedCount;
  const deadline = vendors
    .flatMap((v) => v.progress?.dueDate ?? [])
    .sort()
    .at(-1);
  // Lokasi wajib sebelum barang dicatat datang (email Siap diambil memuatnya).
  const locationMissing = !po.schedule.distributionLocation?.trim();
  const canRecord = !!data?.allVendorsSent && !locationMissing;

  const pembagianOpen = canOpenPhase(po, 6);
  const nextButton = (className?: string) =>
    pembagianOpen ? (
      <Button
        size="lg"
        nativeButton={false}
        render={<Link href={`${base}/pembagian`} />}
        className={className}
      >
        Lanjut ke pembagian →
      </Button>
    ) : (
      <Button
        size="lg"
        disabled
        title="Catat semua barang datang dulu"
        className={className}
      >
        Lanjut ke pembagian →
      </Button>
    );
  const left = !pembagianOpen && data && remaining > 0 && (
    <p className="text-label text-foreground-secondary">
      {remaining} vendor lagi
    </p>
  );
  const refresh = () => {
    production.reload();
    reload();
  };

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <ClosedHeader
        phase={5}
        meta={
          data &&
          [
            `${arrivedCount} dari ${vendors.length} vendor sudah dicatat`,
            deadline && `paling lambat ${shortDate(deadline)}`,
          ]
            .filter(Boolean)
            .join(" · ")
        }
        actions={
          <div className="flex flex-col items-end gap-1.5">
            {nextButton("md:h-12")}
            {left}
          </div>
        }
        menu={
          <>
            <Button
              variant="outline"
              size="lg"
              nativeButton={false}
              render={<Link href={`${base}/bayar-vendor`} />}
            >
              Lihat bayar vendor
            </Button>
            <Button
              variant="outline"
              size="lg"
              nativeButton={false}
              render={<Link href={`${base}/rekap`} />}
            >
              Lihat rekap
            </Button>
          </>
        }
      />

      {production.error ? (
        <LoadError
          error={production.error}
          title="Produksi gagal dimuat"
          onRetry={production.reload}
        />
      ) : !data ? (
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="hidden h-64 rounded-xl md:block" />
        </div>
      ) : (
        <>
          {!readOnly && !data.allVendorsSent && (
            <p className="bg-warning-tint text-warning text-body-sm rounded-xl p-4 font-bold">
              Kirim dan bayar semua vendor dulu sebelum mencatat barang datang.{" "}
              <Link href={`${base}/bayar-vendor`} className="underline">
                Buka bayar vendor
              </Link>
            </p>
          )}
          {!readOnly && data.allVendorsSent && locationMissing && (
            <p className="bg-warning-tint text-warning text-body-sm rounded-xl p-4 font-bold">
              Isi lokasi pembagian dulu sebelum mencatat barang datang.{" "}
              <Link href={`${base}/bidang`} className="underline">
                Atur lokasi
              </Link>
            </p>
          )}
          {!vendors.length && (
            <p className="text-body-sm text-foreground-secondary">
              Belum ada vendor untuk barang di PO ini.
            </p>
          )}
          <div className="flex flex-col gap-5 md:gap-7">
            {sections.map(({ title, list }) => (
              <section key={title} className="flex flex-col gap-3">
                <h2 className="text-h6">{title}</h2>
                <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:items-start xl:grid-cols-3">
                  {list.map((vendor) => (
                    <ProductionCard
                      key={vendor.id}
                      vendor={vendor}
                      rows={vendorRows(vendor, rows)}
                      poId={po.id}
                      poTitle={po.title}
                      readOnly={readOnly}
                      canRecord={canRecord}
                      onRecord={() => setRecordingId(vendor.id)}
                      onPaid={refresh}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      <BottomBar>
        <div className="flex flex-col items-center gap-1.5">
          {left}
          {nextButton("w-full")}
        </div>
      </BottomBar>

      {recordingId && data && (
        <ArrivalDialog
          poId={po.id}
          production={data}
          vendorId={recordingId}
          onClose={() => setRecordingId(null)}
          onSaved={(allArrived) => {
            const vendor = vendors.find((v) => v.id === recordingId);
            setRecordingId(null);
            refresh();
            toast.add({
              title: allArrived
                ? "Semua barang sudah dicatat. Pembagian terbuka."
                : `Barang dari ${vendor?.vendorName ?? "vendor"} dicatat`,
              type: "success",
            });
          }}
        />
      )}
    </div>
  );
}
