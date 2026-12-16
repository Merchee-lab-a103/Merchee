"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ChevronRightIcon, PlusIcon, SearchIcon } from "lucide-react";

import { HelpTip } from "@/components/help-tip";
import { LoadError } from "@/components/load-failed";
import { MoneyInput } from "@/components/money-input";
import { ProductThumb } from "@/components/product-thumb";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  listPackages,
  listProducts,
  updatePackage,
  updateProduct,
  updateProductVendor,
} from "@/lib/api/endpoints";
import type { Package, Product, ProductVendorBody } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { rupiah } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { ListSkeleton, usePo } from "../../po-context";

/**
 * Kolom tabel desktop: barang, vendor, contoh barang, modal, harga jual,
 * perkiraan untung. Di HP tiap barang jadi kartu.
 */
const COLUMNS =
  "grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_8.5rem_7.5rem_8rem_9.5rem] gap-3";
const MERCHEE = "Vendor Merchee";
const NON_MERCHEE = "Non-Merchee";
type Source = typeof MERCHEE | typeof NON_MERCHEE;
type Sample = ProductVendorBody["sampleStatus"];
const SAMPLE_OPTIONS: { value: Sample; label: string }[] = [
  { value: "ACCEPTED", label: "Sesuai" },
  { value: "WAITING", label: "Menunggu" },
];

/**
 * Jenis vendor tinggal dua. Data lama ("Toko online", "Percetakan", dll.)
 * dibaca sebagai Non-Merchee.
 */
const sourceOf = (vendorSource?: string | null): Source =>
  vendorSource?.trim().toLowerCase() === MERCHEE.toLowerCase()
    ? MERCHEE
    : NON_MERCHEE;
/** Vendor Merchee dari Cari vendor: barang punya vendor dan jenisnya Vendor Merchee. */
const pickedFrom = (p: Product) =>
  Boolean(p.vendorId) && sourceOf(p.vendorSource) === MERCHEE;
const hasVendor = (p: Product) => Boolean(p.vendorName?.trim());
const directoryHref = (poId: string, productId: string) =>
  `/dashboard/vendor?${new URLSearchParams({ po: poId, barang: productId })}`;

export function VendorStep() {
  const { poId } = useParams<{ poId: string }>();
  const { data, error, reload } = useApi(`products:${poId}`, () =>
    listProducts(poId),
  );
  const packages = useApi(`packages:${poId}`, () => listPackages(poId));

  if (error)
    return <LoadError error={error} title="PO gagal dimuat" onRetry={reload} />;
  if (!data) return <ListSkeleton />;

  return (
    <section className="flex flex-col gap-3.5 md:max-w-300">
      <Card className="gap-0 py-0 max-md:overflow-visible max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        <VendorTable
          poId={poId}
          products={data}
          packages={packages.data ?? []}
          onProductsChanged={() => {
            reload();
            packages.reload();
          }}
          onPackagesChanged={packages.reload}
        />
      </Card>
    </section>
  );
}

/** Barang atau paket yang harga jualnya sedang diubah. */
type PriceTarget = {
  kind: "product" | "package";
  id: string;
  name: string;
  /** Mis. "Modal dari Konveksi Sinar Jaya" atau isi paket. */
  note: string;
  cost: number | null;
  price: number;
};

/** Barang yang vendornya sedang diatur di sheet. */
type VendorTarget = { product: Product; source?: Source };

function VendorTable({
  poId,
  products,
  packages,
  onProductsChanged,
  onPackagesChanged,
}: {
  poId: string;
  products: Product[];
  packages: Package[];
  onProductsChanged: () => void;
  onPackagesChanged: () => void;
}) {
  const { po } = usePo();
  const router = useRouter();
  // Setelah PO dibuka, vendor dan harga hanya bisa dilihat.
  const editable = po.status === "DRAFT";
  // Dari Cari vendor yang kosong ("Beli di toko"): sheet barang itu langsung
  // terbuka dengan jenis Non-Merchee.
  const toStore = useSearchParams().get("toko");
  const [editing, setEditing] = useState<VendorTarget | null>(() => {
    const product = products.find((p) => p.id === toStore);
    return product && editable ? { product, source: NON_MERCHEE } : null;
  });
  const [pricing, setPricing] = useState<PriceTarget | null>(null);
  // Param dibersihkan supaya muat ulang tidak membuka sheet lagi.
  useEffect(() => {
    if (toStore)
      router.replace(`/dashboard/po/${poId}/vendor`, { scroll: false });
  }, [toStore, poId, router]);

  const costOf = (id: string) =>
    products.find((p) => p.id === id)?.costPerPiece || null;
  const packageCost = (pkg: Package) =>
    pkg.items.reduce<number | null>((sum, item) => {
      const cost = costOf(item.productId);
      return sum === null || cost === null ? null : sum + cost * item.quantity;
    }, 0);
  const missing = products.filter((p) => !hasVendor(p)).length;

  const priceTarget = (p: Product): PriceTarget => ({
    kind: "product",
    id: p.id,
    name: p.name,
    note: hasVendor(p) ? `Modal dari Vendor` : "Vendor belum diisi",
    cost: p.costPerPiece || null,
    price: p.price,
  });
  const cells = (p: Product) => ({
    vendor: (
      <VendorCell
        product={p}
        editable={editable}
        onOpen={() => setEditing({ product: p })}
      />
    ),
    sample: <SampleCell product={p} />,
    price: (
      <PriceValue
        price={p.price}
        label={`Ubah harga jual ${p.name}`}
        onEdit={editable ? () => setPricing(priceTarget(p)) : undefined}
      />
    ),
    profit: <Profit cost={p.costPerPiece || null} price={p.price} />,
  });

  return (
    <>
      <div className="flex flex-col gap-2 pb-3 md:flex-row md:items-start md:justify-between md:gap-4 md:px-5.75 md:py-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-h5 md:text-h4">Vendor per barang</h2>
          <p className="text-body-sm text-foreground-secondary">
            {editable
              ? ""
              : "PO sudah dibuka, jadi vendor dan harga hanya bisa dilihat."}
          </p>
        </div>
        {missing > 0 && (
          <Badge variant="warning" className="shrink-0">
            {missing} barang belum ada vendor
          </Badge>
        )}
      </div>

      {/* Desktop: tabel. */}
      <div className="hidden md:block">
        <div
          className={cn(
            "bg-muted text-caption text-foreground-secondary grid px-5.75 py-3 font-bold tracking-[0.06em] whitespace-nowrap uppercase",
            COLUMNS,
          )}
        >
          <span>Barang</span>
          <span>Vendor</span>
          <span className="flex items-center gap-1.5">
            Contoh barang
            <SampleHelp />
          </span>
          <span className="text-right">Modal / pcs</span>
          <span className="text-right">Harga jual</span>
          <span className="text-right">Perkiraan untung</span>
        </div>
        <ul className="divide-y">
          {products.map((p) => {
            const c = cells(p);
            return (
              <li
                key={p.id}
                className={cn("grid items-center px-5.75 py-3", COLUMNS)}
              >
                <ProductName product={p} />
                {c.vendor}
                {c.sample}
                <span className="text-body-sm text-right font-extrabold">
                  {p.costPerPiece ? rupiah(p.costPerPiece) : "–"}
                </span>
                {c.price}
                <span className="flex justify-end">{c.profit}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* HP: kartu per barang. */}
      <ul className="flex flex-col gap-3 md:hidden">
        {products.map((p) => {
          const c = cells(p);
          return (
            <li
              key={p.id}
              className="bg-card flex flex-col gap-2.5 rounded-lg border p-3.5"
            >
              <div className="flex items-center justify-between gap-3">
                <ProductName product={p} />
                {c.sample}
              </div>
              {c.vendor}
              <div className="grid grid-cols-3 gap-2">
                <MoneyLine label="Modal">
                  <span className="text-body-sm font-extrabold">
                    {p.costPerPiece ? rupiah(p.costPerPiece) : "–"}
                  </span>
                </MoneyLine>
                <MoneyLine label="Harga jual">{c.price}</MoneyLine>
                <MoneyLine label="Untung" end>
                  {c.profit}
                </MoneyLine>
              </div>
            </li>
          );
        })}
      </ul>

      {packages.length > 0 && (
        <PackageList
          packages={packages}
          costOf={packageCost}
          onEdit={
            editable
              ? (pkg, cost, isi) =>
                  setPricing({
                    kind: "package",
                    id: pkg.id,
                    name: pkg.name,
                    note: isi,
                    cost,
                    price: pkg.packagePrice,
                  })
              : undefined
          }
        />
      )}

      <div className="text-caption text-muted-foreground flex flex-col gap-1 pt-3 md:border-t md:px-5.75 md:py-4">
        <p>Harga jual bisa diubah selama PO belum dibuka.</p>
      </div>

      <VendorSheet
        poId={poId}
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={onProductsChanged}
      />
      <PriceDialog
        poId={poId}
        target={pricing}
        onClose={() => setPricing(null)}
        onSaved={
          pricing?.kind === "package" ? onPackagesChanged : onProductsChanged
        }
      />
    </>
  );
}

function ProductName({ product }: { product: Product }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <ProductThumb src={product.imageUrl} className="size-10 shrink-0" />
      <span className="text-body-lg min-w-0 font-extrabold">
        {product.name}
      </span>
    </span>
  );
}

/** Jenis vendor sebagai tag kecil: biru untuk Vendor Merchee. */
function SourceTag({ source }: { source: Source }) {
  return (
    <span
      className={cn(
        "text-caption w-fit rounded-md px-2 py-0.5 font-bold whitespace-nowrap",
        source === MERCHEE
          ? "bg-accent text-accent-foreground"
          : "bg-muted text-foreground-secondary",
      )}
    >
      {source}
    </span>
  );
}

/**
 * Vendor barang: nama dan jenisnya. Di PO draf bisa diklik untuk membuka sheet
 * "Atur vendor"; barang tanpa vendor menampilkan "Isi vendor".
 */
function VendorCell({
  product,
  editable,
  onOpen,
}: {
  product: Product;
  editable: boolean;
  onOpen: () => void;
}) {
  if (!hasVendor(product))
    return editable ? (
      <Button
        variant="dashed"
        onClick={onOpen}
        className="border-primary/50 bg-accent text-body-sm text-primary h-11 w-full justify-start rounded-md md:w-fit"
      >
        <PlusIcon className="size-4" />
        Isi vendor
      </Button>
    ) : (
      <span className="text-body-sm text-foreground-secondary">–</span>
    );
  const content = (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 md:flex-col md:flex-nowrap md:items-start">
      <span className="text-body-sm max-w-full truncate font-bold">
        {product.vendorName}
      </span>
      <SourceTag source={sourceOf(product.vendorSource)} />
    </span>
  );
  if (!editable) return <div className="py-1">{content}</div>;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Atur vendor ${product.name}`}
      className="group/vendor hover:border-input hover:bg-muted focus-visible:ring-ring flex min-w-0 items-center justify-between gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-4 max-md:-mx-2.5 md:-ml-2.5"
    >
      {content}
      <ChevronRightIcon
        aria-hidden
        className="text-muted-foreground group-hover/vendor:text-primary size-4 shrink-0"
      />
    </button>
  );
}

/** Arti pilihan contoh barang, di judul kolom tabel dan di sheet. */
function SampleHelp() {
  return (
    <HelpTip label="Bantuan contoh barang">
      Pilih <b>Sesuai</b> kalau sampel dari vendor sudah dicek dan cocok,{" "}
      <b>Menunggu</b> kalau sampelnya belum datang.
    </HelpTip>
  );
}

/** Contoh barang: hanya status; diganti lewat sheet "Atur vendor". */
function SampleCell({ product }: { product: Product }) {
  if (!hasVendor(product))
    return <span className="text-body-sm text-foreground-secondary">–</span>;
  return product.sampleStatus === "ACCEPTED" ? (
    <Badge variant="info">✓ Sesuai</Badge>
  ) : (
    <Badge variant="warning">Menunggu</Badge>
  );
}

/**
 * Harga jual dengan link "Ubah" di bawahnya (hanya selama PO draf). Di desktop
 * link-nya menggantung, jadi angkanya tetap sejajar dengan kolom lain.
 */
function PriceValue({
  price,
  label,
  onEdit,
}: {
  price: number;
  label: string;
  onEdit?: () => void;
}) {
  return (
    <span className="flex flex-col items-start gap-0.5 md:relative md:items-end">
      <span className="text-body-sm font-extrabold">{rupiah(price)}</span>
      {onEdit && (
        <span className="flex md:absolute md:top-full md:right-0">
          <PriceLink label={label} onClick={onEdit} />
        </span>
      )}
    </span>
  );
}

/** Paket: modal paket = Σ modal barang × jumlah, sejajar kolom uang di atas. */
function PackageList({
  packages,
  costOf,
  onEdit,
}: {
  packages: Package[];
  costOf: (pkg: Package) => number | null;
  onEdit?: (pkg: Package, cost: number | null, isi: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3 pt-5 md:gap-0 md:border-t md:pt-0">
      <div className="flex flex-col gap-0.5 md:px-5.75 md:pt-5 md:pb-3">
        <h3 className="text-h6">Paket</h3>
        <p className="text-caption text-foreground-secondary">
          Modal paket = modal tiap barang × jumlahnya di paket.
        </p>
      </div>
      <div
        className={cn(
          "bg-muted text-caption text-foreground-secondary hidden px-5.75 py-3 font-bold tracking-[0.06em] whitespace-nowrap uppercase md:grid",
          COLUMNS,
        )}
      >
        <span className="col-span-3">Paket</span>
        <span className="text-right">Modal paket</span>
        <span className="text-right">Harga paket</span>
        <span className="text-right">Perkiraan untung</span>
      </div>
      <ul className="flex flex-col gap-3 md:gap-0 md:divide-y">
        {packages.map((pkg) => {
          const cost = costOf(pkg);
          const isi = pkg.items
            .map(
              (i) =>
                `${i.quantity > 1 ? `${i.quantity} ` : ""}${i.product.name}`,
            )
            .join(" + ");
          return (
            <li
              key={pkg.id}
              className={cn(
                "bg-card flex flex-col gap-2.5 rounded-lg border p-3.5 md:grid md:items-center md:rounded-none md:border-0 md:px-5.75 md:py-3",
                COLUMNS,
              )}
            >
              <span className="flex min-w-0 flex-col md:col-span-3">
                <span className="text-body-lg font-extrabold">{pkg.name}</span>
                <span className="text-caption text-foreground-secondary">
                  {isi}
                </span>
              </span>
              <div className="grid grid-cols-3 gap-2 md:contents">
                <MoneyLine label="Modal paket">
                  <span
                    className={cn(
                      "text-body-sm",
                      cost === null
                        ? "text-foreground-secondary"
                        : "font-extrabold",
                    )}
                  >
                    {cost === null ? "Belum lengkap" : rupiah(cost)}
                  </span>
                </MoneyLine>
                <MoneyLine label="Harga paket">
                  <PriceValue
                    price={pkg.packagePrice}
                    label={`Ubah harga ${pkg.name}`}
                    onEdit={onEdit && (() => onEdit(pkg, cost, isi))}
                  />
                </MoneyLine>
                <MoneyLine label="Untung" end>
                  <Profit cost={cost} price={pkg.packagePrice} />
                </MoneyLine>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Satu angka di kartu HP: label kecil di atas nilainya. Di kolom desktop
 * labelnya disembunyikan dan nilainya rata kanan.
 */
function MoneyLine({
  label,
  end,
  children,
}: {
  label: string;
  /** Kolom terakhir di HP, rata kanan. */
  end?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "flex min-w-0 flex-col gap-0.5 md:items-end",
        end && "items-end",
      )}
    >
      <span className="text-caption text-foreground-secondary md:sr-only">
        {label}
      </span>
      {children}
    </span>
  );
}

/**
 * Sheet "Atur vendor": jenis, nama, modal, dan contoh barang satu barang.
 * Vendor Merchee dipilih dari direktori (modal ikut dari penawarannya, tetap
 * boleh diubah mis. untuk ongkir); Non-Merchee diketik.
 */
function VendorSheet({
  poId,
  target,
  onClose,
  onSaved,
}: {
  poId: string;
  target: VendorTarget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <ResponsiveSheet
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      className="sm:max-w-120"
      title={target ? `Atur vendor · ${target.product.name}` : "Atur vendor"}
    >
      {target && (
        <VendorForm
          key={target.product.id}
          poId={poId}
          target={target}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </ResponsiveSheet>
  );
}

function VendorForm({
  poId,
  target,
  onClose,
  onSaved,
}: {
  poId: string;
  target: VendorTarget;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { product } = target;
  const picked = pickedFrom(product);
  const initialSource =
    target.source ??
    (hasVendor(product) ? sourceOf(product.vendorSource) : MERCHEE);
  const [source, setSource] = useState<Source>(initialSource);
  const [name, setName] = useState(
    initialSource === sourceOf(product.vendorSource)
      ? (product.vendorName ?? "")
      : "",
  );
  const [cost, setCost] = useState<number | null>(product.costPerPiece || null);
  const [sample, setSample] = useState<Sample>(
    product.sampleStatus ?? "WAITING",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const merchee = source === MERCHEE;
  // Vendor Merchee tidak bisa diketik; harus dipilih dari direktori.
  const ready = Boolean(name.trim() && cost && (!merchee || picked));
  const directory = directoryHref(poId, product.id);

  function changeSource(next: Source) {
    if (next === source) return;
    setSource(next);
    // Kembali ke jenis semula: nama vendor semula dipakai lagi.
    setName(
      next === sourceOf(product.vendorSource) && hasVendor(product)
        ? product.vendorName!
        : "",
    );
  }

  async function save() {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    try {
      await updateProductVendor(poId, product.id, {
        vendorName: name.trim(),
        vendorSource: source,
        costPerPiece: cost!,
        sampleStatus: sample,
      });
      onSaved();
      onClose();
      toast.add({
        title: `Vendor ${product.name} disimpan`,
        type: "success",
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.status < 500) setError(e.message);
      else toastSaveFailed(save);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-body-sm text-foreground-secondary -mt-2">
        {merchee
          ? picked
            ? "Modal terisi dari penawaran yang dipilih. Ubah jika ada biaya tambahan."
            : "Pilih vendor Merchee dari direktori, atau ganti jenisnya ke Non-Merchee."
          : "Non-Merchee: nama dan modal diketik sendiri."}
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="vendor-source" required>
          Jenis vendor
        </Label>
        <Select
          items={[MERCHEE, NON_MERCHEE].map((v) => ({ value: v, label: v }))}
          value={source}
          onValueChange={(next) => next && changeSource(next as Source)}
        >
          <SelectTrigger id="vendor-source" className="h-11 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[MERCHEE, NON_MERCHEE].map((v) => (
              <SelectItem key={v} value={v}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="vendor-name" required>
          Nama vendor
        </Label>
        {!merchee ? (
          <Input
            id="vendor-name"
            value={name}
            placeholder="Nama toko atau vendor"
            onChange={(e) => setName(e.target.value)}
            className="h-11"
          />
        ) : picked && name ? (
          <div className="bg-muted flex h-11 min-w-0 items-center justify-between gap-2 rounded-md border px-3.5">
            <span id="vendor-name" className="text-body truncate font-bold">
              {name}
            </span>
            <Link
              href={directory}
              className="text-label text-primary shrink-0 font-bold hover:underline"
            >
              Cari vendor lain
            </Link>
          </div>
        ) : (
          <>
            <Button
              id="vendor-name"
              variant="dashed"
              nativeButton={false}
              render={<Link href={directory} />}
              className="border-primary/50 bg-accent text-body-sm h-11 w-full rounded-md"
            >
              <SearchIcon className="size-4" />
              Pilih dari direktori
            </Button>
            <p className="text-caption text-foreground-secondary">
              Modal ikut terisi dari penawaran vendor yang dipilih.
            </p>
          </>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="vendor-cost" required>
            Modal / pcs
          </Label>
          <MoneyInput
            id="vendor-cost"
            value={cost}
            onValueChange={setCost}
            className="h-11"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-label flex items-center gap-1.5 font-semibold">
            Contoh barang
            <SampleHelp />
          </span>
          <div
            role="group"
            aria-label="Contoh barang"
            className="bg-muted grid h-11 grid-cols-2 gap-1 rounded-lg p-1"
          >
            {SAMPLE_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={sample === o.value}
                onClick={() => setSample(o.value)}
                className={cn(
                  "text-body-sm focus-visible:ring-ring rounded-md font-bold outline-none focus-visible:ring-4",
                  sample === o.value
                    ? "bg-card border-input border shadow-xs"
                    : "text-foreground-secondary",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {cost !== null && (
        <ProfitBox cost={cost} price={product.price} unit="/ pcs" />
      )}
      {error && <FieldError>{error}</FieldError>}
      <div className="flex gap-2.5 max-md:flex-col-reverse md:justify-end">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={saving}
          onClick={onClose}
        >
          Batal
        </Button>
        <Button type="submit" size="lg" disabled={saving || !ready}>
          {saving ? "Menyimpan…" : "Simpan vendor"}
        </Button>
      </div>
    </form>
  );
}

/** Kotak perkiraan untung di sheet/dialog: biru, merah kalau rugi. */
function ProfitBox({
  cost,
  price,
  unit,
}: {
  cost: number;
  price: number;
  unit: string;
}) {
  const profit = price - cost;
  return (
    <div
      className={cn(
        "flex flex-col gap-0.5 rounded-lg px-3.5 py-3",
        profit < 0
          ? "bg-destructive-tint text-destructive"
          : "bg-accent text-accent-foreground",
      )}
    >
      <span className="text-body-sm flex items-center justify-between gap-3 font-bold">
        Perkiraan untung {unit}
        <span className="font-extrabold">
          {profit < 0 ? `Rugi ${rupiah(-profit)}` : rupiah(profit)}
        </span>
      </span>
      <span className="text-caption">
        Untung {Math.round((profit / price) * 100)}% dari harga jual
      </span>
    </div>
  );
}

/** Link "Ubah" di bawah harga jual; membuka dialog ubah harga. */
function PriceLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="text-label text-primary focus-visible:ring-ring rounded-sm font-bold outline-none hover:underline focus-visible:ring-4"
    >
      Ubah
    </button>
  );
}

/**
 * Untung per barang/paket, merah kalau harga jual di bawah modal. Di HP ditulis
 * "−Rp5.000" supaya muat satu baris; di desktop "Rugi Rp5.000".
 */
function Profit({ cost, price }: { cost: number | null; price: number }) {
  if (cost === null || !price)
    return (
      <span className="text-caption text-foreground-secondary">
        Modal belum ada
      </span>
    );
  const profit = price - cost;
  const loss = profit < 0;
  return (
    <span
      className={cn(
        "flex flex-col items-end whitespace-nowrap",
        loss ? "text-destructive" : "text-foreground-secondary",
      )}
    >
      <span
        className={cn(
          "text-body-sm font-extrabold",
          !loss && "text-foreground",
        )}
      >
        {loss ? (
          <>
            <span className="md:hidden">−{rupiah(-profit)}</span>
            <span className="max-md:hidden">Rugi {rupiah(-profit)}</span>
          </>
        ) : (
          rupiah(profit)
        )}
      </span>
    </span>
  );
}

/**
 * Ubah harga jual barang atau paket setelah modal dari vendor diketahui. Hanya
 * selama PO draf (BE juga menolak setelahnya). Harga paket tidak ikut berubah.
 */
function PriceDialog({
  poId,
  target,
  onClose,
  onSaved,
}: {
  poId: string;
  target: PriceTarget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <ResponsiveSheet
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      className="sm:max-w-115"
      title="Ubah harga jual"
      description={target && `${target.name} · ${target.note}`}
    >
      {target && (
        <PriceForm
          key={`${target.kind}:${target.id}`}
          poId={poId}
          target={target}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </ResponsiveSheet>
  );
}

function PriceForm({
  poId,
  target,
  onClose,
  onSaved,
}: {
  poId: string;
  target: PriceTarget;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [price, setPrice] = useState<number | null>(target.price);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const product = target.kind === "product";
  const unit = product ? "/ pcs" : "/ paket";

  async function save() {
    if (!price || saving) return;
    if (price === target.price) return onClose();
    setSaving(true);
    setError(null);
    try {
      if (product) await updateProduct(poId, target.id, { price });
      else await updatePackage(poId, target.id, { packagePrice: price });
      onSaved();
      onClose();
      toast.add({
        title: `Harga ${target.name} jadi ${rupiah(price)}`,
        type: "success",
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.status < 500) setError(e.message);
      else toastSaveFailed(save);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="bg-muted text-body-sm flex items-center justify-between gap-3 rounded-lg px-3.5 py-3">
        <span className="text-foreground-secondary">
          {product ? "Modal / pcs" : "Modal paket"}
        </span>
        <span className="font-bold">
          {target.cost === null ? "Belum ada" : rupiah(target.cost)}
        </span>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sell-price" required>
          {product ? "Harga jual / pcs" : "Harga paket"}
        </Label>
        <MoneyInput
          id="sell-price"
          autoFocus
          value={price}
          onValueChange={setPrice}
          aria-invalid={!price || undefined}
          className="h-11"
        />
        {error && <FieldError>{error}</FieldError>}
      </div>
      {target.cost !== null && price ? (
        <ProfitBox cost={target.cost} price={price} unit={unit} />
      ) : null}
      <p className="text-caption text-foreground-secondary">
        {product
          ? `Harga paket yang berisi ${target.name} tidak ikut berubah. Ubah di bagian Paket kalau perlu.`
          : "Harga barang satuan di paket ini tidak ikut berubah."}
      </p>
      <div className="flex gap-2.5 max-md:flex-col-reverse md:justify-end">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={saving}
          onClick={onClose}
        >
          Batal
        </Button>
        <Button type="submit" size="lg" disabled={saving || !price}>
          {saving ? "Menyimpan…" : "Simpan harga"}
        </Button>
      </div>
    </form>
  );
}
