"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { CheckIcon } from "lucide-react";

import { LoadError } from "@/components/load-failed";
import { MoneyInput } from "@/components/money-input";
import { ProductThumb } from "@/components/product-thumb";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { listProducts, updateProductVendor } from "@/lib/api/endpoints";
import type { Product, ProductVendorBody } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { rupiah } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { ListSkeleton } from "../../po-context";
import { useVendors } from "../vendor-context";

export function VendorStep() {
  const { poId } = useParams<{ poId: string }>();
  const { data, error, reload } = useApi(`products:${poId}`, () =>
    listProducts(poId),
  );
  const { vendors, setVendor } = useVendors();
  const [open, setOpen] = useState<string | null>(null);

  if (error)
    return <LoadError error={error} title="PO gagal dimuat" onRetry={reload} />;
  if (!data) return <ListSkeleton />;

  return (
    <section className="flex flex-col gap-3.5 md:max-w-260">
      <Card className="gap-0 py-0 max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        <div className="flex items-center justify-between gap-3 pb-3 md:px-5.75 md:py-5">
          <h2 className="text-h5 md:text-h4">Vendor per barang</h2>
          {/* Pencarian vendor belum ada (Sprint 2); tampil tapi nonaktif. */}
          <Button variant="outline" size="md" disabled title="Segera hadir">
            Cari vendor
          </Button>
        </div>

        <div className="bg-muted text-caption text-foreground-secondary hidden grid-cols-[1fr_7rem_10rem_15rem_5rem] gap-4 px-5.75 py-3 font-bold tracking-[0.06em] uppercase md:grid">
          <span>Barang</span>
          <span className="text-right">Modal / pcs</span>
          <span>Contoh barang</span>
          <span>Vendor</span>
        </div>

        <ul className="flex flex-col gap-3 md:gap-0 md:divide-y">
          {data.map((p) => {
            const stored =
              p.vendorName && p.vendorSource && p.costPerPiece && p.sampleStatus
                ? {
                    vendorName: p.vendorName,
                    vendorSource: p.vendorSource,
                    costPerPiece: p.costPerPiece,
                    sampleStatus: p.sampleStatus,
                  }
                : undefined;
            const vendor = vendors[p.id] ?? stored;
            return open === p.id ? (
              <li key={p.id} className="md:px-5.75 md:py-3">
                <VendorForm
                  poId={poId}
                  product={p}
                  value={vendor}
                  onCancel={() => setOpen(null)}
                  onSaved={(v) => {
                    setVendor(p.id, v);
                    setOpen(null);
                  }}
                />
              </li>
            ) : (
              <VendorRow
                key={p.id}
                product={p}
                vendor={vendor}
                onChange={() => setOpen(p.id)}
              />
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

function SampleBadge({
  status,
}: {
  status?: ProductVendorBody["sampleStatus"];
}) {
  if (!status) return <span className="text-muted-foreground">–</span>;
  return status === "ACCEPTED" ? (
    <Badge variant="info">
      <CheckIcon strokeWidth={3} />
      Sesuai
    </Badge>
  ) : (
    <Badge variant="warning">Menunggu</Badge>
  );
}

function VendorRow({
  product,
  vendor,
  onChange,
}: {
  product: Product;
  vendor?: ProductVendorBody;
  onChange: () => void;
}) {
  const cost = vendor ? rupiah(vendor.costPerPiece) : "–";
  const ganti = (
    <Button variant="outline" size="md" onClick={onChange}>
      Ganti
    </Button>
  );
  return (
    <li className="bg-card rounded-lg border p-3.5 md:rounded-none md:border-0 md:px-5.75 md:py-3">
      {/* Desktop: baris tabel */}
      <div className="hidden grid-cols-[1fr_7rem_10rem_15rem_5rem] items-center gap-4 md:grid">
        <span className="flex items-center gap-3">
          <ProductThumb src={product.imageUrl} className="size-10" />
          <span className="text-body-lg font-extrabold">{product.name}</span>
        </span>
        <span className="text-body-lg text-right font-extrabold">{cost}</span>
        <span>
          <SampleBadge status={vendor?.sampleStatus} />
        </span>
        <span className="min-w-0">
          <span className="text-body block truncate font-bold">
            {vendor?.vendorName ?? "–"}
          </span>
          <span className="text-label text-muted-foreground block truncate">
            {vendor?.vendorSource}
          </span>
        </span>
        <span className="justify-self-end">{ganti}</span>
      </div>
      {/* Mobile: kartu */}
      <div className="flex flex-col gap-3 md:hidden">
        <div className="flex items-center gap-3">
          <ProductThumb src={product.imageUrl} className="size-11" />
          <span className="min-w-0 flex-1">
            <span className="text-body-lg block font-extrabold">
              {product.name}
            </span>
            <span className="text-label text-muted-foreground block truncate">
              {vendor ? `${vendor.vendorName} · ${vendor.vendorSource}` : "–"}
            </span>
          </span>
          {ganti}
        </div>
        <div className="text-label text-foreground-secondary flex items-center justify-between border-t pt-3">
          <span>
            Modal <b className="text-foreground text-body">{cost}</b> / pcs
          </span>
          <SampleBadge status={vendor?.sampleStatus} />
        </div>
      </div>
    </li>
  );
}

const VENDOR_TYPES = ["Vendor Merchee", "Percetakan", "Toko online"];

/** Form isi vendor manual, dibuka dari tombol "Ganti". */
function VendorForm({
  poId,
  product,
  value,
  onCancel,
  onSaved,
}: {
  poId: string;
  product: Product;
  value?: ProductVendorBody;
  onCancel: () => void;
  onSaved: (vendor: ProductVendorBody) => void;
}) {
  const [vendorName, setVendorName] = useState(value?.vendorName ?? "");
  const [vendorSource, setVendorSource] = useState(value?.vendorSource ?? "");
  const [costPerPiece, setCost] = useState<number | null>(
    value?.costPerPiece ?? null,
  );
  const [sampleStatus, setSample] = useState<ProductVendorBody["sampleStatus"]>(
    value?.sampleStatus ?? "WAITING",
  );
  const [saving, setSaving] = useState(false);
  const ready = vendorName.trim() && vendorSource.trim() && costPerPiece;

  async function save() {
    if (!costPerPiece) return;
    setSaving(true);
    const body = {
      vendorName: vendorName.trim(),
      vendorSource: vendorSource.trim(),
      costPerPiece,
      sampleStatus,
    };
    try {
      await updateProductVendor(poId, product.id, body);
      onSaved(body);
    } catch (e) {
      setSaving(false);
      if (!(e instanceof ApiError && e.status === 401)) toastSaveFailed(save);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) save();
      }}
      className="bg-card border-primary flex flex-col gap-3 rounded-lg border-2 p-3.5 md:grid md:grid-cols-4 md:items-start md:gap-4"
    >
      <p className="text-body-lg font-extrabold md:col-span-4">
        {product.name}
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`vendor-${product.id}`} required>
          Nama vendor
        </Label>
        <Input
          id={`vendor-${product.id}`}
          value={vendorName}
          onChange={(e) => setVendorName(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        {/* Di WBS namanya "sumber". */}
        <Label htmlFor={`source-${product.id}`} required>
          Jenis vendor
        </Label>
        <Input
          id={`source-${product.id}`}
          value={vendorSource}
          placeholder="Contoh: Percetakan"
          onChange={(e) => setVendorSource(e.target.value)}
        />
        <div className="flex flex-wrap gap-1.5">
          {VENDOR_TYPES.map((t) => (
            <Button
              key={t}
              type="button"
              variant="outline"
              size="xs"
              aria-pressed={vendorSource === t}
              onClick={() => setVendorSource(t)}
              className="aria-pressed:border-primary aria-pressed:bg-accent"
            >
              {t}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`cost-${product.id}`} required>
          Modal per pcs
        </Label>
        <MoneyInput
          id={`cost-${product.id}`}
          value={costPerPiece}
          onValueChange={setCost}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-label text-foreground-secondary font-semibold">
          Contoh barang
        </span>
        <div
          role="group"
          aria-label="Contoh barang"
          aria-describedby={`sample-${product.id}`}
          className="flex h-12 gap-2"
        >
          {(["ACCEPTED", "WAITING"] as const).map((s) => (
            <Button
              key={s}
              type="button"
              variant="outline"
              size="md"
              aria-pressed={sampleStatus === s}
              onClick={() => setSample(s)}
              className={cn(
                "h-12 flex-1",
                sampleStatus === s && "border-primary bg-accent",
              )}
            >
              {s === "ACCEPTED" ? "Sesuai" : "Menunggu"}
            </Button>
          ))}
        </div>
        <p
          id={`sample-${product.id}`}
          className="text-caption text-muted-foreground"
        >
          Sampel barang dari vendor ini. Pilih <b>Sesuai</b> kalau sudah dicek
          dan cocok, <b>Menunggu</b> kalau sampelnya belum datang.
        </p>
      </div>
      <div className="flex gap-2.5 md:col-span-4 md:justify-end">
        <Button
          type="button"
          variant="outline"
          size="md"
          className="flex-1 md:flex-none"
          onClick={onCancel}
        >
          Batal
        </Button>
        <Button
          type="submit"
          size="md"
          className="flex-1 md:flex-none"
          disabled={!ready || saving}
        >
          Simpan
        </Button>
      </div>
    </form>
  );
}
