"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { SearchIcon } from "lucide-react";

import { LoadError } from "@/components/load-failed";
import { MoneyInput } from "@/components/money-input";
import { ProductThumb } from "@/components/product-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
const MERCHEE = "Vendor Merchee";
const STORE = "Toko online";
/** Jenis vendor: vendor Merchee (lewat Cari vendor) atau dibeli di toko online. */
const VENDOR_TYPES = [MERCHEE, STORE];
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
 * Jenis vendor (di WBS: sumber): dropdown seperti Contoh barang. Jenis lama di luar
 * daftar (mis. "Percetakan") tetap ditampilkan sampai diganti.
 */
function VendorSourceSelect({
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
  const current = VENDOR_TYPES.find((t) => same(t, value)) ?? value.trim();
  const items = [
    { value: null, label: "Pilih jenis" },
    ...VENDOR_TYPES.map((t) => ({ value: t, label: t })),
    ...(current && !VENDOR_TYPES.includes(current)
      ? [{ value: current, label: current }]
      : []),
  ];
  return (
    <Select
      items={items}
      value={current || null}
      onValueChange={(next) => next && onChange(next)}
      disabled={disabled}
    >
      <SelectTrigger id={id} size="sm" className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {VENDOR_TYPES.map((type) => (
          <SelectItem key={type} value={type}>
            {type}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type Row = {
  product: Product;
  vendorName: string;
  vendorSource: string;
  /** Vendor Merchee yang dipilih lewat Cari vendor (punya akun portal). */
  picked: boolean;
  costPerPiece: number | null;
  sampleStatus: ProductVendorBody["sampleStatus"];
  dirty: boolean;
};

/**
 * Isian yang belum disimpan, per PO. Disimpan di sessionStorage supaya tidak hilang
 * saat PIC membuka direktori vendor (di luar wizard) lalu kembali.
 */
type Draft = Pick<
  Row,
  "vendorName" | "vendorSource" | "picked" | "costPerPiece" | "sampleStatus"
> & {
  /** Vendor barang di server saat isian dibuat, untuk tahu kalau sudah diganti. */
  baseVendorId: string | null;
  baseVendorName: string;
};
const draftKey = (poId: string) => `merchee:vendor-draft:${poId}`;

function readDrafts(poId: string): Record<string, Draft> {
  try {
    return JSON.parse(sessionStorage.getItem(draftKey(poId)) ?? "{}");
  } catch {
    return {};
  }
}

function writeDrafts(poId: string, rows: Row[]) {
  try {
    const drafts = Object.fromEntries(
      rows
        .filter((r) => r.dirty)
        .map((r): [string, Draft] => [
          r.product.id,
          {
            vendorName: r.vendorName,
            vendorSource: r.vendorSource,
            picked: r.picked,
            costPerPiece: r.costPerPiece,
            sampleStatus: r.sampleStatus,
            baseVendorId: r.product.vendorId ?? null,
            baseVendorName: r.product.vendorName ?? "",
          },
        ]),
    );
    if (Object.keys(drafts).length)
      sessionStorage.setItem(draftKey(poId), JSON.stringify(drafts));
    else sessionStorage.removeItem(draftKey(poId));
  } catch {
    // sessionStorage tidak tersedia (mis. mode privat ketat): isian tidak diingat.
  }
}

const isMerchee = (r: Pick<Row, "vendorSource">) =>
  same(r.vendorSource, MERCHEE);
/** Vendor Merchee dari Cari vendor: barang punya vendor dan jenisnya Vendor Merchee. */
const pickedFrom = (p: Product) =>
  Boolean(p.vendorId) && same(p.vendorSource ?? "", MERCHEE);

/** Isi lengkap untuk API, atau `null` kalau masih ada yang kosong. */
function vendorFields(r: Row): ProductVendorBody | null {
  const vendorName = r.vendorName.trim();
  const vendorSource = r.vendorSource.trim();
  if (!vendorName || !vendorSource || !r.costPerPiece) return null;
  // Vendor Merchee tidak bisa diketik; harus dipilih dari direktori.
  if (isMerchee(r) && !r.picked) return null;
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
  const { po } = usePo();
  const router = useRouter();
  // Dari Cari vendor yang kosong ("Beli di toko"): jenis barang ini jadi Toko online.
  const toStore = useSearchParams().get("toko");
  const [rows, setRows] = useState<Row[]>(() => {
    const drafts = readDrafts(poId);
    const restored = products.map((product): Row => {
      const v = vendors[product.id];
      const row: Row = {
        product,
        vendorName: v?.vendorName ?? product.vendorName ?? "",
        vendorSource: v?.vendorSource ?? product.vendorSource ?? "",
        picked: pickedFrom(product),
        costPerPiece: v?.costPerPiece ?? (product.costPerPiece || null),
        sampleStatus: v?.sampleStatus ?? product.sampleStatus ?? "WAITING",
        dirty: false,
      };
      // Isian yang belum disimpan dipulihkan, kecuali vendornya baru saja
      // dipilih di direktori: data server lebih baru.
      const draft = drafts[product.id];
      if (
        !draft ||
        draft.baseVendorId !== (product.vendorId ?? null) ||
        draft.baseVendorName !== (product.vendorName ?? "")
      )
        return row;
      return {
        ...row,
        vendorName: draft.vendorName,
        vendorSource: draft.vendorSource,
        picked: draft.picked,
        costPerPiece: draft.costPerPiece,
        sampleStatus: draft.sampleStatus,
        dirty: true,
      };
    });
    if (!toStore || po.status !== "DRAFT") return restored;
    return restored.map((r) =>
      r.product.id === toStore && !same(r.vendorSource, STORE)
        ? {
            ...r,
            vendorSource: STORE,
            picked: false,
            vendorName: "",
            dirty: true,
          }
        : r,
    );
  });
  // Param dibersihkan supaya muat ulang tidak menerapkannya lagi.
  useEffect(() => {
    if (toStore)
      router.replace(`/dashboard/po/${poId}/vendor`, { scroll: false });
  }, [toStore, poId, router]);
  const [saving, setSaving] = useState(false);
  // Setelah PO dibuka, data vendor hanya bisa dilihat.
  const locked = saving || po.status !== "DRAFT";
  // "Coba lagi" di toast harus memakai baris terbaru, bukan isi saat toast dibuat.
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  });
  // Ingat isian yang belum disimpan; dihapus begitu semuanya tersimpan.
  useEffect(() => writeDrafts(poId, rows), [poId, rows]);

  function patch(id: string, value: Partial<Row>) {
    setRows((all) =>
      all.map((r) =>
        r.product.id === id ? { ...r, ...value, dirty: true } : r,
      ),
    );
  }

  /**
   * Ganti jenis vendor. Ke Vendor Merchee: nama dipilih dari direktori (vendor
   * pilihan awal dikembalikan). Dari Vendor Merchee ke jenis lain: nama dikosongkan.
   */
  function changeSource(row: Row, vendorSource: string) {
    const next = { ...row, vendorSource };
    if (isMerchee(next) === isMerchee(row)) return patch(row.product.id, next);
    const original = pickedFrom(row.product);
    patch(
      row.product.id,
      isMerchee(next)
        ? {
            vendorSource,
            picked: original,
            vendorName: original ? (row.product.vendorName ?? "") : "",
          }
        : { vendorSource, picked: false, vendorName: "" },
    );
  }

  const pending = rows.filter((r) => r.dirty);
  const ready = pending.length > 0 && pending.every((r) => vendorFields(r));
  const unpicked = pending.some((r) => isMerchee(r) && !r.picked);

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
          Jenis vendor
          <RequiredMark />
        </span>
        <span>
          Nama vendor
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
                <span className="text-body-lg min-w-0 font-extrabold">
                  {row.product.name}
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
                {/* Di WBS namanya "sumber": Vendor Merchee atau Toko online. */}
                <Label htmlFor={`source-${id}`} required className={label}>
                  Jenis vendor
                </Label>
                <VendorSourceSelect
                  id={`source-${id}`}
                  value={row.vendorSource}
                  onChange={(vendorSource) => changeSource(row, vendorSource)}
                  disabled={locked}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor={`vendor-${id}`} required className={label}>
                  Nama vendor
                </Label>
                <VendorNameField
                  id={`vendor-${id}`}
                  row={row}
                  directory={`/dashboard/vendor?${new URLSearchParams({ po: poId, barang: id })}`}
                  draft={po.status === "DRAFT"}
                  disabled={locked}
                  onChange={(vendorName) => patch(id, { vendorName })}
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
        <div className="text-caption text-muted-foreground flex flex-col gap-1">
          <p id="sample-hint">
            Contoh barang: pilih <b>Sesuai</b> kalau sampel dari vendor sudah
            dicek dan cocok, <b>Menunggu</b> kalau sampelnya belum datang.
          </p>
        </div>
        {pending.length > 0 && (
          <div className="flex shrink-0 flex-col gap-1.5 md:flex-row md:items-center md:gap-3">
            {!ready && (
              <p className="text-caption text-warning md:max-w-70 md:text-right">
                {unpicked
                  ? "Pilih Vendor Merchee dari direktori, atau ganti jenis vendornya."
                  : "Lengkapi modal, jenis, dan nama vendor di baris yang diubah."}
              </p>
            )}
            <Button
              type="button"
              size="lg"
              disabled={saving || !ready}
              onClick={saveAll}
              className="w-full md:h-11 md:w-auto"
            >
              {saving ? "Menyimpan…" : "Simpan vendor"}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

/**
 * Nama vendor mengikuti jenisnya: Vendor Merchee dipilih dari direktori (Cari
 * vendor), jenis lain diketik. Jenis belum dipilih = isi jenis dulu.
 */
function VendorNameField({
  id,
  row,
  directory,
  draft,
  disabled,
  onChange,
}: {
  id: string;
  row: Row;
  /** Link Cari vendor untuk barang ini. */
  directory: string;
  draft: boolean;
  disabled: boolean;
  onChange: (vendorName: string) => void;
}) {
  if (isMerchee(row) && row.picked)
    return (
      <div className="bg-muted flex h-11 min-w-0 items-center justify-between gap-2 rounded-md border px-3.5">
        <span id={id} className="text-body-lg truncate font-semibold">
          {row.vendorName}
        </span>
        {draft && !disabled && (
          <Link
            href={directory}
            className="text-label text-primary shrink-0 font-bold hover:underline"
          >
            Ganti
          </Link>
        )}
      </div>
    );
  if (isMerchee(row) && draft)
    return (
      <Button
        id={id}
        variant="dashed"
        nativeButton={false}
        disabled={disabled}
        render={<Link href={directory} />}
        className="border-primary/50 bg-accent text-body-sm h-11 w-full rounded-md"
      >
        <SearchIcon className="size-4" />
        Pilih dari direktori
      </Button>
    );
  const noSource = !row.vendorSource.trim();
  return (
    <Input
      id={id}
      value={row.vendorName}
      placeholder={noSource ? "Pilih jenis dulu" : "Nama vendor"}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled || (noSource && !row.vendorName.trim())}
      className="h-11"
    />
  );
}
