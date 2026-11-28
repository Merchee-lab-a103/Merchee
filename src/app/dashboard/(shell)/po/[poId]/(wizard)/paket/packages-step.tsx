"use client";

import { useRef, useState } from "react";
import { useParams } from "next/navigation";
import { CheckIcon, Trash2Icon } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { DiscardButton } from "@/components/discard-button";
import { EditorCard } from "@/components/editor-card";
import { ItemRow } from "@/components/item-row";
import { LoadError } from "@/components/load-failed";
import { MoneyInput } from "@/components/money-input";
import { ProductThumb } from "@/components/product-thumb";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label, RequiredMark } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import {
  createPackage,
  deletePackage,
  listPackages,
  listProducts,
  updatePackage,
} from "@/lib/api/endpoints";
import type { Package, Product } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { rupiah } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { useClickOutside } from "@/lib/use-click-outside";
import { cn } from "@/lib/utils";

import { ListSkeleton } from "../../po-context";

type Draft = { name: string; price: number | null; productIds: string[] };

export function PackagesStep() {
  const { poId } = useParams<{ poId: string }>();
  const packages = useApi(`packages:${poId}`, () => listPackages(poId));
  const products = useApi(`products:${poId}`, () => listProducts(poId));
  // Cuma satu kartu yang terbuka. "new" = kartu paket baru.
  const [open, setOpen] = useState<string | null>(null);
  const [created, setCreated] = useState<Package | null>(null);
  const show = (id: string) => setOpen(id);
  const hide = (id: string) => setOpen((o) => (o === id ? null : o));

  const error = packages.error ?? products.error;
  if (error)
    return (
      <LoadError
        error={error}
        title="PO gagal dimuat"
        onRetry={() => {
          packages.reload();
          products.reload();
        }}
      />
    );
  if (!packages.data || !products.data) return <ListSkeleton />;
  const productList = products.data;

  const list =
    created && !packages.data.some((p) => p.id === created.id)
      ? [...packages.data, created]
      : packages.data;
  const newOpen = open === "new" || list.length === 0;
  const addButton = { onClick: () => show("new") };

  return (
    <section className="flex flex-col gap-3.5 md:max-w-235">
      <div className="flex items-center justify-between">
        <h2 className="text-h5 md:text-h4">
          Paket{" "}
          <span className="text-muted-foreground text-body font-semibold tracking-normal">
            (opsional)
          </span>
        </h2>
        <Button
          variant="outline"
          size="md"
          className="hidden md:inline-flex"
          {...addButton}
        >
          + Buat paket
        </Button>
      </div>

      {list.map((pkg) =>
        open === pkg.id ? (
          <PackageEditor
            key={pkg.id}
            poId={poId}
            pkg={pkg}
            products={productList}
            onSaved={packages.reload}
            onClose={() => hide(pkg.id)}
            onDeleted={() => {
              setCreated((c) => (c?.id === pkg.id ? null : c));
              hide(pkg.id);
              packages.reload();
            }}
          />
        ) : (
          <PackageRow key={pkg.id} pkg={pkg} onEdit={() => show(pkg.id)} />
        ),
      )}
      {newOpen && (
        <PackageEditor
          key="new"
          poId={poId}
          products={productList}
          onSaved={(pkg) => {
            setCreated(pkg);
            // Jangan dibuka lagi kalau kartunya sudah ditutup waktu masih menyimpan.
            setOpen((o) => (o === "new" ? pkg.id : o));
            packages.reload();
          }}
          onClose={() => hide("new")}
          // Kalau belum ada paket sama sekali, kartu ini tidak bisa ditutup.
          onDiscard={list.length > 0 ? () => hide("new") : undefined}
        />
      )}

      <Button variant="dashed" size="lg" className="md:hidden" {...addButton}>
        + Buat paket
      </Button>
    </section>
  );
}

function PackageRow({ pkg, onEdit }: { pkg: Package; onEdit: () => void }) {
  return (
    <ItemRow
      title={pkg.name}
      subtitle={pkg.items.map((i) => i.product.name).join(", ")}
      value={rupiah(pkg.packagePrice)}
      onEdit={onEdit}
    />
  );
}

function PackageEditor({
  poId,
  pkg,
  products,
  onSaved,
  onClose,
  onDiscard,
  onDeleted,
}: {
  poId: string;
  pkg?: Package;
  products: Product[];
  onSaved: (pkg: Package) => void;
  onClose: () => void;
  /** Khusus kartu baru: buang isian tanpa menyimpan. */
  onDiscard?: () => void;
  onDeleted?: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => ({
    name: pkg?.name ?? "",
    price: pkg?.packagePrice ?? null,
    productIds: pkg?.items.map((i) => i.productId) ?? [],
  }));
  const latest = useRef(draft);
  const dirty = useRef(false);
  const packageId = useRef(pkg?.id);
  const creating = useRef(false);
  const [checked, setChecked] = useState(false);

  const originalPrice = products
    .filter((p) => draft.productIds.includes(p.id))
    .reduce((total, p) => total + p.price, 0);
  const savings = draft.price ? originalPrice - draft.price : 0;

  async function save(next: Draft) {
    // Nama wajib, tapi belum ada pesan error-nya; cukup tunda simpan.
    if (!next.name.trim() || !next.price || !next.productIds.length) {
      setChecked(true);
      return;
    }
    if (creating.current) return;
    dirty.current = false;
    // Belum ada input jumlah, jadi tiap barang dihitung 1.
    const body = {
      name: next.name.trim(),
      packagePrice: next.price,
      items: next.productIds.map((productId) => ({ productId, quantity: 1 })),
    };
    const id = packageId.current;
    if (!id) creating.current = true;
    try {
      const saved = id
        ? await updatePackage(poId, id, body)
        : await createPackage(poId, body);
      packageId.current = saved.id;
      onSaved(saved);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(() => save(latest.current));
    } finally {
      creating.current = false;
    }
  }

  function change(patch: Partial<Draft>, persist = true) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
    if (persist) save(next);
    else dirty.current = true;
  }

  function toggle(productId: string) {
    const ids = latest.current.productIds;
    change({
      productIds: ids.includes(productId)
        ? ids.filter((id) => id !== productId)
        : [...ids, productId],
    });
  }

  const blur = () => dirty.current && save(latest.current);

  // Klik di luar kartu = simpan lalu tutup. Kalau belum lengkap, kartu tetap terbuka.
  useClickOutside(card, () => {
    if (confirming) return;
    const d = latest.current;
    const filled = d.name.trim() || d.price || d.productIds.length;
    if (filled && (!d.name.trim() || !d.price || !d.productIds.length)) {
      setChecked(true);
      return;
    }
    if (dirty.current) save(d);
    onClose();
  });

  async function remove() {
    const id = packageId.current;
    if (!id) return;
    setDeleting(true);
    try {
      await deletePackage(poId, id);
      setConfirming(false);
      onDeleted?.();
    } catch (e) {
      setDeleting(false);
      if (!(e instanceof ApiError && e.status === 401)) toastSaveFailed(remove);
    }
  }

  return (
    <EditorCard ref={card} className="flex flex-col gap-4 md:gap-5">
      {onDiscard && !pkg && <DiscardButton onClick={onDiscard} />}
      <div className="flex flex-col gap-4 md:flex-row">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="package-name" required>
            Nama paket
          </Label>
          <Input
            id="package-name"
            value={draft.name}
            onChange={(e) => change({ name: e.target.value }, false)}
            onBlur={blur}
            className="text-h6 h-13.5 rounded-[14px] md:text-[22px] md:font-extrabold"
          />
        </div>
        <div className="flex flex-col gap-1.5 md:w-82.5">
          <Label htmlFor="package-price" required>
            Harga paket
          </Label>
          <MoneyInput
            id="package-price"
            value={draft.price}
            aria-invalid={checked && !draft.price}
            onValueChange={(price) => change({ price }, false)}
            onBlur={blur}
            className="text-h6 md:text-accent-foreground h-13.5 rounded-[14px] md:text-[22px] md:font-extrabold"
          />
          {checked && !draft.price && (
            <FieldError>Harga wajib diisi.</FieldError>
          )}
        </div>
      </div>

      <div className="md:bg-muted flex flex-wrap items-center gap-x-3 gap-y-2 md:rounded-md md:px-4.5 md:py-3.5">
        <span className="text-body-sm text-foreground-secondary">
          Harga asli kalau beli satuan
        </span>
        <span
          className={cn(
            "text-body ml-auto font-extrabold md:ml-0 md:text-[18px]",
            savings > 0 && "text-foreground-secondary line-through",
          )}
        >
          {rupiah(originalPrice)}
        </span>
        {savings > 0 && (
          <Badge className="max-md:bg-accent max-md:text-accent-foreground basis-auto md:ml-auto">
            Hemat {rupiah(savings)}
          </Badge>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t pt-4 md:border-0 md:pt-0">
        <span className="text-body font-bold">
          Isi paket
          <RequiredMark />
        </span>
        <div className="grid gap-2.5 md:grid-cols-5 md:gap-3">
          {products.map((p) => {
            const on = draft.productIds.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(p.id)}
                className={cn(
                  "flex items-center gap-3 rounded-lg border p-2.5 text-left md:flex-col md:items-stretch md:gap-3 md:p-3",
                  on ? "border-primary bg-muted border-2" : "border-border",
                )}
              >
                <ProductThumb
                  src={p.imageUrl}
                  className="size-12 rounded-md md:h-23 md:w-full"
                />
                <span className="flex min-w-0 flex-1 items-end gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="text-body block truncate font-extrabold">
                      {p.name}
                    </span>
                    <span className="text-label text-foreground-secondary">
                      {rupiah(p.price)}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-sm border md:rounded-full",
                      on
                        ? "bg-primary border-primary text-primary-foreground"
                        : "border-input bg-card",
                    )}
                  >
                    {on && <CheckIcon className="size-3.5" strokeWidth={3} />}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {checked && !draft.productIds.length && (
          <FieldError>Pilih minimal satu barang.</FieldError>
        )}
      </div>

      {pkg && (
        <div className="flex justify-end">
          <Button
            variant="destructive"
            size="md"
            onClick={() => setConfirming(true)}
          >
            <Trash2Icon className="size-4" />
            Hapus
          </Button>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={`Hapus ${pkg.name}?`}
            confirmLabel="Hapus"
            pending={deleting}
            onConfirm={remove}
          />
        </div>
      )}
    </EditorCard>
  );
}
