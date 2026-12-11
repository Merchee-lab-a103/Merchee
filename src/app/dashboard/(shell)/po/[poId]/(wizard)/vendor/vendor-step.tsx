"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { LoadError } from "@/components/load-failed";
import { MoneyInput } from "@/components/money-input";
import { ProductThumb } from "@/components/product-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label, RequiredMark } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { listProducts, updateProductVendor } from "@/lib/api/endpoints";
import type { Product, ProductVendorBody } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { ListSkeleton, usePo } from "../../po-context";
import { useVendors } from "../vendor-context";

/** Kolom tabel desktop. Di HP tiap baris jadi kartu berlabel. */
const COLUMNS =
  "md:grid-cols-[minmax(0,1fr)_9rem_minmax(0,1fr)_minmax(0,1fr)_11.5rem] md:gap-3";
const VENDOR_TYPES = ["Vendor Merchee", "Percetakan", "Toko online"];
const SAMPLE_OPTIONS: {
  value: ProductVendorBody["sampleStatus"];
  label: string;
}[] = [
  { value: "ACCEPTED", label: "Sesuai" },
  { value: "WAITING", label: "Menunggu" },
];

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Jenis vendor (di WBS: sumber): pilih dari daftar, atau ketik sendiri lalu pilih
 * "Pakai …" supaya jenis baru ikut tersimpan.
 */
function VendorSourceCombobox({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const items = [...VENDOR_TYPES];
  if (value && !items.some((t) => same(t, value))) items.push(value);
  if (typed && !items.some((t) => same(t, typed))) items.push(typed);
  return (
    <Combobox
      items={items}
      value={value || null}
      onValueChange={(next) => onChange(next ?? "")}
      onInputValueChange={setQuery}
      autoHighlight
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        placeholder="Pilih atau ketik"
        disabled={disabled}
        className="h-11 w-full"
      />
      <ComboboxContent>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item === typed && item !== value ? `Pakai "${item}"` : item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

type Row = {
  product: Product;
  vendorName: string;
  vendorSource: string;
  costPerPiece: number | null;
  sampleStatus: ProductVendorBody["sampleStatus"];
  dirty: boolean;
};

/** Isi lengkap untuk API, atau `null` kalau masih ada yang kosong. */
function vendorFields(r: Row): ProductVendorBody | null {
  const vendorName = r.vendorName.trim();
  const vendorSource = r.vendorSource.trim();
  if (!vendorName || !vendorSource || !r.costPerPiece) return null;
  return {
    vendorName,
    vendorSource,
    costPerPiece: r.costPerPiece,
    sampleStatus: r.sampleStatus,
  };
}

export function VendorStep() {
  const { poId } = useParams<{ poId: string }>();
  const { data, error, reload } = useApi(`products:${poId}`, () =>
    listProducts(poId),
  );

  if (error)
    return <LoadError error={error} title="PO gagal dimuat" onRetry={reload} />;
  if (!data) return <ListSkeleton />;

  return (
    <section className="flex flex-col gap-3.5 md:max-w-300">
      <Card className="gap-0 py-0 max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        <Rows poId={poId} products={data} />
      </Card>
    </section>
  );
}

function Rows({ poId, products }: { poId: string; products: Product[] }) {
  // Simpanan terakhir di langkah ini, karena data barang di cache bisa ketinggalan.
  const { vendors, setVendor } = useVendors();
  const [rows, setRows] = useState<Row[]>(() =>
    products.map((product) => {
      const v = vendors[product.id];
      return {
        product,
        vendorName: v?.vendorName ?? product.vendorName ?? "",
        vendorSource: v?.vendorSource ?? product.vendorSource ?? "",
        costPerPiece: v?.costPerPiece ?? (product.costPerPiece || null),
        sampleStatus: v?.sampleStatus ?? product.sampleStatus ?? "WAITING",
        dirty: false,
      };
    }),
  );
  const { po } = usePo();
  const [saving, setSaving] = useState(false);
  // Setelah PO dibuka, data vendor hanya bisa dilihat.
  const locked = saving || po.status !== "DRAFT";
  // "Coba lagi" di toast harus memakai baris terbaru, bukan isi saat toast dibuat.
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  });

  function patch(id: string, value: Partial<Row>) {
    setRows((all) =>
      all.map((r) =>
        r.product.id === id ? { ...r, ...value, dirty: true } : r,
      ),
    );
  }

  const pending = rows.filter((r) => r.dirty);
  const ready = pending.length > 0 && pending.every((r) => vendorFields(r));

  // Satu tombol untuk semua baris yang diubah, seperti tabel Bidang.
  async function saveAll() {
    const todo = latest.current.filter((r) => r.dirty);
    if (saving || !todo.length || !todo.every((r) => vendorFields(r))) return;
    setSaving(true);
    try {
      for (const row of todo) {
        const body = vendorFields(row)!;
        await updateProductVendor(poId, row.product.id, body);
        setVendor(row.product.id, body);
        setRows((all) =>
          all.map((r) =>
            r.product.id === row.product.id ? { ...r, dirty: false } : r,
          ),
        );
      }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(saveAll);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 pb-3 md:px-5.75 md:py-5">
        <h2 className="text-h5 md:text-h4">Vendor per barang</h2>
      </div>

      <div
        className={cn(
          "bg-muted text-caption text-foreground-secondary hidden px-5.75 py-3 font-bold tracking-[0.06em] whitespace-nowrap uppercase md:grid",
          COLUMNS,
        )}
      >
        <span>Barang</span>
        <span>
          Modal / pcs
          <RequiredMark />
        </span>
        <span>
          Nama vendor
          <RequiredMark />
        </span>
        <span>
          Jenis vendor
          <RequiredMark />
        </span>
        <span>Contoh barang</span>
      </div>

      <ul className="flex flex-col gap-3 md:gap-0 md:divide-y">
        {rows.map((row) => {
          const id = row.product.id;
          // Label hanya untuk HP; di desktop judul kolom sudah jadi labelnya.
          const label = "md:sr-only";
          return (
            <li
              key={id}
              className={cn(
                "bg-card flex flex-col gap-3 rounded-lg border p-3.5 md:grid md:items-center md:rounded-none md:border-0 md:px-5.75 md:py-2.5",
                COLUMNS,
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <ProductThumb
                  src={row.product.imageUrl}
                  className="size-10 shrink-0"
                />
                <span className="flex min-w-0 flex-col items-start">
                  <span className="text-body-lg font-extrabold">
                    {row.product.name}
                  </span>
                  {po.status === "DRAFT" && (
                    <Link
                      href={`/dashboard/vendor?${new URLSearchParams({ po: poId, barang: id })}`}
                      className="text-label text-primary font-bold hover:underline"
                    >
                      {row.vendorName.trim() ? "Ganti vendor" : "Cari vendor"}
                    </Link>
                  )}
                </span>
              </span>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`cost-${id}`} required className={label}>
                  Modal per pcs
                </Label>
                <MoneyInput
                  id={`cost-${id}`}
                  value={row.costPerPiece}
                  onValueChange={(costPerPiece) => patch(id, { costPerPiece })}
                  disabled={locked}
                  className="h-11"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`vendor-${id}`} required className={label}>
                  Nama vendor
                </Label>
                <Input
                  id={`vendor-${id}`}
                  value={row.vendorName}
                  placeholder="Nama vendor"
                  onChange={(e) => patch(id, { vendorName: e.target.value })}
                  disabled={locked}
                  className="h-11"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                {/* Di WBS namanya "sumber". Pilih dari daftar atau ketik sendiri. */}
                <Label htmlFor={`source-${id}`} required className={label}>
                  Jenis vendor
                </Label>
                <VendorSourceCombobox
                  id={`source-${id}`}
                  value={row.vendorSource}
                  onChange={(vendorSource) => patch(id, { vendorSource })}
                  disabled={locked}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`sample-${id}`} className={label}>
                  Contoh barang
                </Label>
                <Select
                  items={SAMPLE_OPTIONS}
                  value={row.sampleStatus}
                  onValueChange={(sampleStatus) =>
                    sampleStatus && patch(id, { sampleStatus })
                  }
                  disabled={locked}
                >
                  <SelectTrigger
                    id={`sample-${id}`}
                    size="sm"
                    aria-describedby="sample-hint"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SAMPLE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-3 pt-3 md:flex-row md:items-center md:justify-between md:border-t md:px-5.75 md:py-4">
        <p id="sample-hint" className="text-caption text-muted-foreground">
          Contoh barang: pilih <b>Sesuai</b> kalau sampel dari vendor sudah
          dicek dan cocok, <b>Menunggu</b> kalau sampelnya belum datang.
        </p>
        {pending.length > 0 && (
          <div className="flex shrink-0 flex-col gap-1.5 md:items-end">
            <Button
              type="button"
              size="lg"
              disabled={saving || !ready}
              onClick={saveAll}
              className="w-full md:h-11 md:w-auto"
            >
              {saving ? "Menyimpan…" : "Simpan vendor"}
            </Button>
            {!ready && (
              <p className="text-caption text-warning">
                Lengkapi modal, nama, dan jenis vendor di baris yang diubah.
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}
