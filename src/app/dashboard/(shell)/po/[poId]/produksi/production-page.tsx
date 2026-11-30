"use client";

import { useState } from "react";
import Link from "next/link";
import { LoadError } from "@/components/load-failed";
import { PhaseSteps } from "@/components/phase-steps";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/client";
import {
  getProduction,
  payVendor,
  recordArrivals,
  startProduction,
  uploadFile,
} from "@/lib/api/endpoints";
import type { ArrivalInput, Production } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { rupiah, shortDate } from "@/lib/format";
import { ListSkeleton, usePo } from "../po-context";

export function ProductionPage() {
  const { po, reload } = usePo();
  const enabled = po.status === "CLOSED" || po.status === "COMPLETED";
  const production = useApi(enabled ? `production:${po.id}` : null, () =>
    getProduction(po.id),
  );
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/dashboard/po/${po.id}`;
  const readOnly = po.status === "COMPLETED";
  async function save(action: () => Promise<unknown>) {
    setSaving(true);
    setError(null);
    try {
      await action();
      production.reload();
      reload();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal menyimpan. Coba lagi.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (!enabled)
    return (
      <Link href={`${base}/${po.status === "OPEN" ? "pesanan" : "barang"}`}>
        Kembali ke PO
      </Link>
    );
  if (production.error)
    return (
      <LoadError
        error={production.error}
        title="Produksi gagal dimuat"
        onRetry={production.reload}
      />
    );
  if (!production.data) return <ListSkeleton />;

  const data = production.data;
  const ready =
    data.arrivalChecklist.length > 0 &&
    data.arrivalChecklist.every((row) => row.receivedQty !== null);
  return (
    <div className="flex flex-col gap-5 pb-10">
      <h1 className="text-h2">{po.title}</h1>
      <PhaseSteps
        current={4}
        hrefs={[
          undefined,
          `${base}/pesanan`,
          `${base}/rekap`,
          undefined,
          ready ? `${base}/pembagian` : undefined,
          `${base}/keuangan`,
        ]}
      />
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Card className="gap-3 p-4">
        <h2 className="text-h5">Produksi</h2>
        {data.productionStartedAt ? (
          <p>
            Produksi dimulai {shortDate(data.productionStartedAt)}
            {data.estimatedArrivalDate
              ? ` · Perkiraan tiba ${shortDate(data.estimatedArrivalDate)}`
              : ""}
          </p>
        ) : data.allVendorsSent && !readOnly ? (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save(() => startProduction(po.id, date || undefined));
            }}
          >
            <label className="grid gap-1">
              Perkiraan tiba
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <Button disabled={saving}>Mulai produksi</Button>
          </form>
        ) : (
          <p>
            {readOnly
              ? "Produksi belum tercatat."
              : "Catat pengiriman untuk semua vendor sebelum memulai produksi."}
          </p>
        )}
        <Link className="underline" href={`${base}/rekap`}>
          Lihat rekap &amp; kirim
        </Link>
      </Card>
      {(["Pembayaran vendor", "Toko online"] as const).map((group) => {
        const vendors = data.vendorOrders.filter(
          (vendor) =>
            (vendor.paymentScheme === "ONLINE_STORE") ===
            (group === "Toko online"),
        );
        if (!vendors.length) return null;
        return (
          <Card key={group} className="gap-3 p-4">
            <h2 className="text-h5">{group}</h2>
            {vendors.map((vendor) => (
              <section key={vendor.id} className="grid gap-2 border-t pt-3">
                <h3 className="font-bold">{vendor.vendorName}</h3>
                <p>
                  {rupiah(vendor.totalCost)} ·{" "}
                  {vendor.paymentStatus === "PAID"
                    ? "Lunas"
                    : vendor.paymentStatus === "DP_PAID"
                      ? `DP ${rupiah(vendor.payNowAmount)} · sisa ${rupiah(vendor.totalCost - vendor.payNowAmount)}`
                      : "Belum dibayar"}
                </p>
                {vendor.bankAccount && (
                  <p>
                    {vendor.bankAccount.providerCode}{" "}
                    {vendor.bankAccount.accountNumber} ·{" "}
                    {vendor.bankAccount.accountName}
                  </p>
                )}
                {vendor.proofUrl && (
                  <a href={vendor.proofUrl} className="underline">
                    {vendor.paymentScheme === "DP_50"
                      ? "Bukti DP"
                      : "Bukti bayar"}
                  </a>
                )}
                {vendor.finalProofUrl && (
                  <a href={vendor.finalProofUrl} className="underline">
                    Bukti pelunasan
                  </a>
                )}
                {!readOnly && vendor.paymentStatus === "DP_PAID" && (
                  <label className="grid gap-1">
                    Unggah bukti pelunasan
                    <Input
                      type="file"
                      accept="image/jpeg,image/png,application/pdf"
                      disabled={saving}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file)
                          void save(async () => {
                            const upload = await uploadFile(
                              file,
                              po.id,
                              "VENDOR_PROOF",
                            );
                            await payVendor(po.id, vendor.id, upload.fileUrl);
                          });
                      }}
                    />
                  </label>
                )}
              </section>
            ))}
          </Card>
        );
      })}
      <Card className="gap-3 p-4">
        <h2 className="text-h5">Barang datang</h2>
        {!data.arrivalChecklist.length && (
          <p>Belum ada barang untuk dicatat.</p>
        )}
        {data.arrivalChecklist.map((row) => (
          <ArrivalRow
            key={JSON.stringify([
              row.productId,
              row.variantKey,
              row.receivedQty,
              row.shortages,
            ])}
            row={row}
            editable={!readOnly && Boolean(data.productionStartedAt)}
            saving={saving}
            onSave={(item) => save(() => recordArrivals(po.id, [item]))}
          />
        ))}
      </Card>
      <div className="flex flex-wrap gap-4">
        {ready && (
          <Link className="underline" href={`${base}/pembagian`}>
            Lanjut ke Pembagian
          </Link>
        )}
        <Link className="underline" href={`${base}/keuangan`}>
          Lihat Keuangan
        </Link>
      </div>
    </div>
  );
}

function ArrivalRow({
  row,
  editable,
  saving,
  onSave,
}: {
  row: Production["arrivalChecklist"][number];
  editable: boolean;
  saving: boolean;
  onSave: (item: ArrivalInput) => Promise<void>;
}) {
  const [count, setCount] = useState(row.receivedQty?.toString() ?? "");
  const [allocations, setAllocations] = useState(
    Object.fromEntries(
      row.shortages.map((s) => [s.subsectionId, s.missingQty]),
    ),
  );
  const shortage =
    count === "" ? 0 : Math.max(0, row.promisedQty - Number(count));

  return (
    <form
      className="grid gap-2 border-t pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (count === "") return;
        void onSave({
          productId: row.productId,
          variantKey: row.variantKey,
          receivedQty: Number(count),
          shortages: shortage
            ? Object.entries(allocations)
                .filter(([, missingQty]) => missingQty > 0)
                .map(([subsectionId, missingQty]) => ({
                  subsectionId,
                  missingQty,
                  note: row.shortages.find(
                    (s) => s.subsectionId === subsectionId,
                  )?.note,
                }))
            : [],
        });
      }}
    >
      <h3 className="font-bold">
        {[row.name, ...Object.values(row.options)].join(" · ")}
      </h3>
      <p>
        Dipesan {row.promisedQty} · Diterima{" "}
        {row.receivedQty ?? "belum dicatat"}
      </p>
      {editable && (
        <>
          <label className="grid max-w-xs gap-1">
            Jumlah diterima
            <Input
              type="number"
              min="0"
              max="2147483647"
              required
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
          {shortage > 0 && (
            <fieldset className="grid gap-2">
              <legend>Alokasi kekurangan {shortage} pcs</legend>
              {row.subsections.map((section) => (
                <label className="grid max-w-xs gap-1" key={section.id}>
                  {section.name}
                  <Input
                    type="number"
                    min="0"
                    max={Math.min(shortage, section.orderedQty)}
                    value={allocations[section.id] || ""}
                    onChange={(e) =>
                      setAllocations({
                        ...allocations,
                        [section.id]: Number(e.target.value),
                      })
                    }
                  />
                </label>
              ))}
            </fieldset>
          )}
          <Button
            disabled={saving || count === ""}
            className="w-fit"
            variant="outline"
          >
            Simpan jumlah
          </Button>
        </>
      )}
    </form>
  );
}
