"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { BottomBar } from "@/components/bottom-bar";
import { LoadError } from "@/components/load-failed";
import { canOpenPhase } from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { getProduction, startProduction } from "@/lib/api/endpoints";
import type { Production } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import {
  groupProducts,
  productStatus,
  type ArrivalStatus,
} from "@/lib/arrival-form";
import { rupiah, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { ClosedHeader } from "../closed-header";
import { usePo } from "../po-context";
import { ArrivalDialog } from "./arrival-dialog";
import {
  chatLink,
  progressLabel,
  ProofLink,
  VendorProgressCard,
  type ProductionVendor,
} from "./vendor-progress";

/** Tahap 5 "Produksi" : progres tiap vendor, pelunasan, dan barang datang. */
export function ProductionPage() {
  const { po, reload } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;
  const enabled = po.status === "CLOSED" || po.status === "COMPLETED";
  const readOnly = po.status === "COMPLETED";
  const production = useApi(enabled ? `production:${po.id}` : null, () =>
    getProduction(po.id),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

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

  const vendors = data?.vendorOrders ?? [];
  const makers = vendors.filter((v) => v.paymentScheme !== "ONLINE_STORE");
  const stores = vendors.filter((v) => v.paymentScheme === "ONLINE_STORE");
  const storesSection = (className?: string) =>
    stores.length > 0 && (
      <section className={cn("flex flex-col gap-3", className)}>
        <div className="flex items-baseline justify-between">
          <h2 className="text-h5">Toko online</h2>
          <span className="text-body-sm text-foreground-secondary">
            {stores.length} toko
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-2 md:gap-4">
          {stores.map((store) => (
            <StoreCard key={store.id} store={store} status={statusOf(store)} />
          ))}
        </div>
      </section>
    );
  const selected = makers.find((v) => v.id === selectedId) ?? makers[0];
  const chat = selected && chatLink(selected, po.title);
  const deadline = vendors
    .flatMap((v) => v.progress?.dueDate ?? [])
    .sort()
    .at(-1);
  const statusOf = (vendor: ProductionVendor): ArrivalStatus =>
    productStatus(
      (data?.arrivalChecklist ?? []).filter((r) =>
        vendor.items.some((i) => i.productId === r.productId),
      ),
    );

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <ClosedHeader
        phase={5}
        meta={
          deadline && `Semua barang sampai paling lambat ${shortDate(deadline)}`
        }
        actions={
          <>
            {chat && (
              <Button
                variant="outline"
                size="lg"
                nativeButton={false}
                render={<a href={chat} target="_blank" rel="noreferrer" />}
              >
                Chat {selected.vendorName}
              </Button>
            )}
            {nextButton()}
          </>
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
        <div className="grid gap-3.5 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-5">
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      ) : (
        <>
          {!data.allVendorsSent && !readOnly && (
            <p className="bg-warning-tint text-warning text-body-sm rounded-xl p-4 font-bold">
              Kirim pesanan ke semua vendor di Bayar vendor dulu.
            </p>
          )}
          {makers.length > 0 && (
            <div
              className="-mx-4 flex gap-2.5 overflow-x-auto px-4 md:mx-0 md:gap-3 md:px-0"
              role="tablist"
              aria-label="Vendor"
            >
              {makers.map((vendor) => (
                <VendorTab
                  key={vendor.id}
                  vendor={vendor}
                  status={statusOf(vendor)}
                  active={vendor.id === selected?.id}
                  onSelect={() => setSelectedId(vendor.id)}
                />
              ))}
            </div>
          )}

          <div className="grid items-start gap-3.5 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-5">
            {selected ? (
              <VendorProgressCard
                key={selected.id}
                vendor={selected}
                poId={po.id}
                poTitle={po.title}
                shortage={statusOf(selected).kind === "SHORT"}
                readOnly={readOnly}
                onPaid={() => {
                  production.reload();
                  reload();
                }}
              />
            ) : stores.length > 0 ? (
              // Hanya toko online: isi kolom kiri supaya tidak kosong. Di HP tetap
              // di bawah kartu Barang datang.
              storesSection("max-md:order-last")
            ) : (
              <div className="hidden md:block" />
            )}
            <ArrivalCard
              data={data}
              disabled={readOnly || !data.allVendorsSent}
              // Lokasi wajib sebelum barang dicatat datang (email Siap diambil memuatnya).
              locationHref={
                po.schedule.distributionLocation?.trim()
                  ? undefined
                  : `/dashboard/po/${po.id}/bidang`
              }
              onRecord={() => setRecording(true)}
            />
          </div>

          {selected && storesSection()}
        </>
      )}

      <BottomBar>{nextButton("w-full")}</BottomBar>

      {recording && data && (
        <ArrivalDialog
          poId={po.id}
          production={data}
          onClose={() => setRecording(false)}
          onSaved={(allArrived) => {
            setRecording(false);
            production.reload();
            reload();
            if (allArrived)
              toast.add({
                title: "Semua barang sudah dicatat, Pembagian terbuka",
                type: "success",
              });
          }}
        />
      )}
    </div>
  );
}

function arrivalText(status: ArrivalStatus) {
  switch (status.kind) {
    case "COMPLETE":
      return `✓ Datang${status.at ? ` ${shortDate(status.at)}` : ""}`;
    case "SHORT":
      return `Kurang ${status.missing}`;
    case "PARTIAL":
      return "Sebagian datang";
    default:
      return "Belum datang";
  }
}

function VendorTab({
  vendor,
  status,
  active,
  onSelect,
}: {
  vendor: ProductionVendor;
  status: ArrivalStatus;
  active: boolean;
  onSelect: () => void;
}) {
  const items = vendor.items
    .map((i) => `${i.productName} ${i.qty}`)
    .join(" · ");
  const line = vendor.progress
    ? progressLabel(vendor.progress)
    : `${arrivalText(status)}${vendor.paymentStatus === "PAID" ? " ✓ Lunas" : ""}`;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onSelect}
      className={cn(
        "bg-card flex shrink-0 flex-col items-start gap-0.5 rounded-xl border-2 px-4 py-3 text-left md:min-w-72 md:px-4.5 md:py-3.5",
        active ? "border-primary" : "border-border",
      )}
    >
      <span className="text-body font-bold">{vendor.vendorName}</span>
      <span className="text-caption text-foreground-secondary hidden md:block">
        {vendor.progress
          ? items
          : `${vendor.vendorSource ?? "Vendor"} · ${items}`}
      </span>
      <span
        className={cn(
          "text-label font-bold",
          vendor.progress?.state === "REJECTED" || status.kind === "SHORT"
            ? "text-destructive"
            : "text-primary",
        )}
      >
        {line}
      </span>
    </button>
  );
}

function StatusChip({ status }: { status: ArrivalStatus }) {
  const text =
    status.kind === "COMPLETE"
      ? `✓ Lengkap${status.at ? ` (${shortDate(status.at)})` : ""}`
      : arrivalText(status);
  return (
    <Badge
      variant={
        status.kind === "COMPLETE"
          ? "info"
          : status.kind === "SHORT"
            ? "destructive"
            : status.kind === "PARTIAL"
              ? "warning"
              : "outline"
      }
    >
      {text}
    </Badge>
  );
}

function ArrivalCard({
  data,
  disabled,
  locationHref,
  onRecord,
}: {
  data: Production;
  disabled: boolean;
  /** Diisi kalau lokasi pembagian masih kosong: link untuk mengisinya. */
  locationHref?: string;
  onRecord: () => void;
}) {
  const products = groupProducts(data.arrivalChecklist);
  const vendorOf = (productId: string) =>
    data.vendorOrders.find((v) =>
      v.items.some((i) => i.productId === productId),
    )?.vendorName;
  const done = products.filter(
    (p) => productStatus(p.rows).kind === "COMPLETE",
  ).length;
  return (
    <section className="bg-card flex flex-col overflow-hidden rounded-xl border">
      <div className="flex items-baseline justify-between px-4 pt-4 pb-3 md:px-5.5 md:pt-5.5">
        <h2 className="text-h5 md:text-h4">Barang datang</h2>
        <p className="text-body-sm text-foreground-secondary">
          <span className="text-primary text-h4 md:text-h3 font-extrabold">
            {done}
          </span>{" "}
          / {products.length}
        </p>
      </div>
      {products.length === 0 ? (
        <p className="text-body-sm text-foreground-secondary px-4 pb-4 md:px-5.5">
          Belum ada barang untuk dicatat.
        </p>
      ) : (
        <table className="w-full">
          <thead className="bg-muted hidden md:table-header-group">
            <tr className="text-caption text-foreground-secondary text-left uppercase">
              <th className="px-5.5 py-2.5 font-bold">Barang</th>
              <th className="px-2 py-2.5 text-right font-bold">Jumlah</th>
              <th className="px-5.5 py-2.5 font-bold">Status</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.productId} className="border-t">
                <td className="py-3 pr-2 pl-4 md:pl-5.5">
                  <p className="text-body-sm font-bold">
                    {p.name}
                    <span className="text-foreground-secondary font-semibold md:hidden">
                      {" "}
                      · {p.rows.reduce((s, r) => s + r.promisedQty, 0)}
                    </span>
                  </p>
                  <p className="text-caption text-foreground-secondary">
                    {vendorOf(p.productId) ?? "-"}
                  </p>
                </td>
                <td className="text-body hidden px-2 py-3 text-right font-bold md:table-cell">
                  {p.rows.reduce((s, r) => s + r.promisedQty, 0)}
                </td>
                <td className="py-3 pr-4 pl-2 text-right md:pr-5.5 md:text-left">
                  <StatusChip status={productStatus(p.rows)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="flex flex-col gap-2.5 px-4 pt-2 pb-4 md:px-5.5 md:pb-5.5">
        {locationHref && (
          <p className="bg-warning-tint text-warning text-body-sm rounded-lg p-3">
            Isi lokasi pembagian dulu sebelum mencatat barang datang.{" "}
            <Link href={locationHref} className="font-bold underline">
              Atur lokasi
            </Link>
          </p>
        )}
        <Button
          className="bg-foreground hover:bg-foreground/90 w-full"
          disabled={disabled || products.length === 0 || Boolean(locationHref)}
          onClick={onRecord}
        >
          Catat barang datang
        </Button>
      </div>
    </section>
  );
}

function StoreCard({
  store,
  status,
}: {
  store: ProductionVendor;
  status: ArrivalStatus;
}) {
  return (
    <article className="bg-card flex flex-col gap-3 rounded-xl border p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-body font-bold">{store.vendorName}</h3>
          <p className="text-caption text-foreground-secondary">
            Toko online · {store.items.map((i) => i.productName).join(", ")}
          </p>
        </div>
        <StatusChip status={status} />
      </div>
      {store.items.map((item) => (
        <div
          key={item.productName}
          className="text-body-sm flex items-baseline justify-between gap-3"
        >
          <span className="text-foreground-secondary">
            {item.qty} × {rupiah(item.costPerPiece)}
          </span>
          <span className="text-body-lg font-extrabold">
            {rupiah(item.subtotal)}
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between border-t pt-3">
        <span className="text-primary text-body-sm font-bold">
          {store.paymentStatus === "PAID" ? "✓ Lunas" : "Belum dibayar"}
        </span>
        <ProofLink url={store.proofUrl} alt={`Struk ${store.vendorName}`} />
      </div>
    </article>
  );
}
