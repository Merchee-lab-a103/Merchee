"use client";

import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";

import { ProductThumb } from "@/components/product-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError, apiFetch } from "@/lib/api/client";
import type { BuyerCatalog, BuyerProduct } from "@/lib/buyer-orders";
import { variantSelectionKey } from "@/lib/buyer-variants";
import { rupiah, shortDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  BuyerBrand,
  BuyerSteps,
  BuyerColumns,
  OrderSummary,
  summaryOptions,
  TotalBar,
} from "./buyer-ui";
import { PackageThumb } from "./package-thumb";
import { VariantPicker } from "./variant-picker";

type Options = Record<string, string>;
type StandaloneSelection = { id: number; quantity: number; options: Options };

function QuantityControl({
  label,
  quantity,
  onChange,
}: {
  label: string;
  quantity: number;
  onChange: (delta: number) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        size="icon"
        variant="outline"
        aria-label={`Kurangi ${label}`}
        onClick={() => onChange(-1)}
      >
        −
      </Button>
      <span className="text-label font-bold">{quantity}</span>
      <Button
        size="icon"
        variant="outline"
        aria-label={`Tambah ${label}`}
        onClick={() => onChange(1)}
      >
        +
      </Button>
    </div>
  );
}

export function Checkout({
  catalog,
  initialName,
  daysLeft,
  isOwner = false,
}: {
  catalog: BuyerCatalog;
  initialName: string;
  daysLeft: number;
  /** Yang membuka adalah PIC pemilik PO ini: tidak bisa memesan. */
  isOwner?: boolean;
}) {
  const router = useRouter();
  const buyerPath = `/po/${encodeURIComponent(catalog.publicSlug)}`;
  const [packageId, setPackageId] = useState<string | null>(null);
  const [packageOptions, setPackageOptions] = useState<Record<string, Options>>(
    {},
  );
  const [items, setItems] = useState<Record<string, StandaloneSelection[]>>({});
  const nextSelectionId = useRef(0);
  const [details, setDetails] = useState(false);
  const [fullName, setFullName] = useState(initialName);
  const [subsectionId, setSubsectionId] = useState("");
  // PO umum tidak memakai bidang: pembeli ambil sendiri di lokasi pembagian.
  const general = catalog.targetType === "GENERAL";
  const noSubsections = !general && !catalog.subsections.length;
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);

  const selectedPackage = catalog.packages.find((pkg) => pkg.id === packageId);
  const standaloneGroups = new Map<
    string,
    { product: BuyerProduct; quantity: number; options: Options }
  >();
  for (const product of catalog.products) {
    for (const { quantity, options } of items[product.id] ?? []) {
      const key = variantSelectionKey(product.id, options);
      standaloneGroups.set(key, {
        product,
        options,
        quantity: (standaloneGroups.get(key)?.quantity ?? 0) + quantity,
      });
    }
  }
  const standalone = Array.from(standaloneGroups, ([id, line]) => ({
    id,
    ...line,
  }));
  const total =
    (selectedPackage?.packagePrice ?? 0) +
    standalone.reduce(
      (sum, { product, quantity }) => sum + product.price * quantity,
      0,
    );
  const complete = (product: BuyerProduct, options: Options = {}) =>
    product.variants.every(
      ({ typeName, options: allowed }) =>
        Object.hasOwn(options, typeName) && allowed.includes(options[typeName]),
    );
  const canContinue =
    total > 0 &&
    (selectedPackage?.items.every(({ id, product }) =>
      complete(product, packageOptions[id]),
    ) ??
      true) &&
    standalone.every(({ product, options }) => complete(product, options));

  function goToDetails(next: boolean) {
    setError(null);
    setDetails(next);
    window.scrollTo({ top: 0 });
  }

  function addSelection(product: BuyerProduct) {
    const line = { id: nextSelectionId.current++, quantity: 1, options: {} };
    setItems((current) => {
      const selections = current[product.id] ?? [];
      if (!product.variants.length && selections.length) return current;
      return { ...current, [product.id]: [...selections, line] };
    });
  }

  function updateSelection(
    productId: string,
    selectionId: number,
    update: (line: StandaloneSelection) => StandaloneSelection,
  ) {
    setItems((current) => ({
      ...current,
      [productId]: (current[productId] ?? [])
        .map((line) => (line.id === selectionId ? update(line) : line))
        .filter(({ quantity }) => quantity > 0),
    }));
  }

  function changeQuantity(
    productId: string,
    selectionId: number,
    delta: number,
  ) {
    updateSelection(productId, selectionId, (line) => ({
      ...line,
      quantity: line.quantity + delta,
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !canContinue) return;
    setError(null);
    if (!fullName.trim()) {
      setError({ code: "INVALID_NAME", message: "Isi nama lengkap kamu." });
      return;
    }
    if (!general && !subsectionId) {
      setError({ code: "INVALID_SUBSECTION", message: "Pilih bidang kamu." });
      return;
    }

    setSaving(true);
    try {
      await apiFetch(
        `/api/public/pos/${encodeURIComponent(catalog.publicSlug)}/orders`,
        {
          method: "POST",
          body: JSON.stringify({
            fullName,
            ...(!general && { subsectionId }),
            package: selectedPackage
              ? {
                  id: selectedPackage.id,
                  options: Object.fromEntries(
                    selectedPackage.items.map(({ id }) => [
                      id,
                      packageOptions[id] ?? {},
                    ]),
                  ),
                }
              : null,
            items: standalone.map(({ product, quantity, options }) => ({
              productId: product.id,
              quantity,
              options,
            })),
          }),
        },
      );
      router.replace(`${buyerPath}/pesanan`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "PO_CLOSED") {
        router.refresh();
        return;
      }
      setError(
        cause instanceof ApiError && cause.status < 500
          ? { code: cause.code, message: cause.message }
          : {
              code: "SAVE_FAILED",
              message: "Pesanan gagal disimpan. Coba lagi.",
            },
      );
      setSaving(false);
    }
  }

  const summary = (title: string, plain = false) => (
    <OrderSummary
      title={title}
      plain={plain}
      packages={
        selectedPackage
          ? [
              {
                id: selectedPackage.id,
                name: selectedPackage.name,
                amount: selectedPackage.packagePrice,
                items: selectedPackage.items.map(
                  ({ id, product, quantity }) => ({
                    id,
                    name: product.name,
                    quantity,
                    options: summaryOptions(
                      packageOptions[id],
                      product.variants,
                    ),
                  }),
                ),
              },
            ]
          : []
      }
      standalone={standalone.map(({ id, product, options, quantity }) => ({
        id,
        name: product.name,
        quantity,
        amount: product.price * quantity,
        options: summaryOptions(options, product.variants),
      }))}
    />
  );

  if (details) {
    return (
      <form
        onSubmit={submit}
        noValidate
        className="space-y-4 pb-24 lg:space-y-6 lg:pb-0"
      >
        <div>
          <Button
            variant="ghost"
            size="md"
            type="button"
            className="-ml-2 px-2"
            disabled={saving}
            onClick={() => goToDetails(false)}
          >
            <ArrowLeftIcon aria-hidden="true" /> Kembali
          </Button>
          <div className="lg:hidden">
            <BuyerSteps current={2} />
          </div>
          <h1 className="text-h1-mobile lg:text-h1">Data kamu</h1>
          <div className="hidden lg:block">
            <BuyerSteps current={2} />
          </div>
        </div>
        <BuyerColumns>
          <Card className="gap-3 p-4 lg:gap-5 lg:p-6">
            <h2 className="text-h5 hidden lg:block">Data pemesan</h2>
            <Field>
              <FieldLabel htmlFor="buyer-full-name">Nama lengkap</FieldLabel>
              <Input
                id="buyer-full-name"
                value={fullName}
                onChange={(event) => {
                  const name = event.target.value;
                  setFullName(name);
                  if (error?.code === "INVALID_NAME" && name.trim())
                    setError(null);
                }}
                autoComplete="name"
                required
                aria-invalid={error?.code === "INVALID_NAME"}
                aria-describedby={
                  error?.code === "INVALID_NAME"
                    ? "buyer-name-error"
                    : undefined
                }
              />
              {error?.code === "INVALID_NAME" && (
                <FieldError id="buyer-name-error">{error.message}</FieldError>
              )}
            </Field>
            {!general && (
              <Field>
                <FieldLabel htmlFor="buyer-subsection">Bidang</FieldLabel>
                <Select
                  items={[
                    { value: null, label: "Pilih bidang" },
                    ...catalog.subsections.map(({ id, name }) => ({
                      value: id,
                      label: name,
                    })),
                  ]}
                  value={subsectionId || null}
                  onValueChange={(next) => {
                    setSubsectionId(next ?? "");
                    if (error?.code === "INVALID_SUBSECTION" && next)
                      setError(null);
                  }}
                  required
                  disabled={noSubsections}
                >
                  <SelectTrigger
                    id="buyer-subsection"
                    aria-invalid={error?.code === "INVALID_SUBSECTION"}
                    aria-describedby={
                      error?.code === "INVALID_SUBSECTION"
                        ? "buyer-subsection-error"
                        : undefined
                    }
                    className="w-full min-w-0"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {catalog.subsections.map(({ id, name }) => (
                      <SelectItem key={id} value={id}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {noSubsections && (
                  <FieldError>Bidang belum disiapkan oleh panitia.</FieldError>
                )}
                {error?.code === "INVALID_SUBSECTION" && (
                  <FieldError id="buyer-subsection-error">
                    {error.message}
                  </FieldError>
                )}
              </Field>
            )}
          </Card>
          <aside className="space-y-4 lg:sticky lg:top-8">
            <div className="lg:hidden">{summary("Pesanan")}</div>
            {error &&
              !["INVALID_NAME", "INVALID_SUBSECTION"].includes(error.code) && (
                <FieldError>{error.message}</FieldError>
              )}
            <TotalBar total={total} summary={summary("Pesanan", true)}>
              <Button
                type="submit"
                size="lg"
                disabled={saving || noSubsections}
                className="text-body-sm min-w-0 flex-1 px-3 whitespace-normal lg:h-12 lg:flex-none lg:py-0"
              >
                {saving ? "Menyimpan…" : "Lanjut ke pembayaran"}
              </Button>
            </TotalBar>
          </aside>
        </BuyerColumns>
      </form>
    );
  }

  return (
    <div className="space-y-4 pb-24 lg:space-y-6 lg:pb-0">
      <header className="space-y-1.5">
        <BuyerBrand className="lg:hidden">
          {catalog.organization.name}
        </BuyerBrand>
        <h1 className="text-h1-mobile lg:text-h1">Pesan merch staff</h1>
        <p className="text-body-sm text-foreground-secondary wrap-break-word">
          {/* Desktop: nama PO sudah ada di header atas. */}
          <span className="lg:hidden">{catalog.title}</span>
          <span className="block">
            Tutup <strong>{shortDateTime(catalog.orderDeadline!)}</strong> ·{" "}
            {daysLeft} hari lagi
          </span>
        </p>
      </header>
      {catalog.packages.length > 0 && (
        <h2 className="text-title">Beli Bundle</h2>
      )}
      <BuyerColumns>
        <div className="min-w-0 space-y-4 lg:space-y-5">
          {catalog.packages.map((pkg) => (
            <Card key={pkg.id} className="gap-3 p-3 lg:gap-5 lg:p-7">
              <PackageThumb
                imageUrl={pkg.imageUrl}
                productImages={pkg.items.map((i) => i.product.imageUrl)}
                className="aspect-[2/1] max-h-62.5 w-full"
              />
              <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
                <div className="flex flex-col gap-3 lg:gap-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 lg:contents">
                    <h2 className="text-h5 lg:text-h4 min-w-0 wrap-break-word">
                      {pkg.name}
                    </h2>
                    <p className="text-h5 text-accent-foreground lg:text-h3 lg:order-last">
                      {rupiah(pkg.packagePrice)}
                    </p>
                  </div>
                  <p className="text-body-sm text-muted-foreground -mt-2 lg:mt-0">
                    {pkg.items
                      .map(({ product, quantity }) =>
                        quantity > 1
                          ? `${product.name} × ${quantity}`
                          : product.name,
                      )
                      .join(" + ")}
                  </p>
                </div>
                <div className="flex flex-col gap-3">
                  {pkg.id === packageId &&
                    pkg.items.map(({ id, product }) => (
                      <VariantPicker
                        key={id}
                        product={product}
                        group={id}
                        showProductName
                        selected={packageOptions[id] ?? {}}
                        onChange={(typeName, value) =>
                          setPackageOptions((current) => ({
                            ...current,
                            [id]: { ...current[id], [typeName]: value },
                          }))
                        }
                      />
                    ))}
                  {/* "Hapus paket" sengaja dibuat beda dari tombol varian (teks merah + ikon). */}
                  <Button
                    size="md"
                    variant={pkg.id === packageId ? "ghost" : "outline"}
                    disabled={!pkg.selectable}
                    onClick={() => {
                      setPackageId(pkg.id === packageId ? null : pkg.id);
                      setPackageOptions({});
                    }}
                    className={cn(
                      pkg.id === packageId &&
                        "text-destructive hover:bg-destructive-tint self-center",
                    )}
                  >
                    {pkg.id === packageId ? (
                      <>
                        <Trash2Icon />
                        Hapus paket
                      </>
                    ) : (
                      "Pilih paket"
                    )}
                  </Button>
                  {!pkg.selectable && (
                    <p className="text-body-sm text-muted-foreground">
                      Pilihan varian paket ini belum tersedia.
                    </p>
                  )}
                </div>
              </div>
            </Card>
          ))}
          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-title">Beli satuan</h2>
            {!catalog.products.length && (
              <p className="text-body-sm text-muted-foreground">
                Belum ada merch untuk dipesan.
              </p>
            )}
            {catalog.products.map((product) => {
              const lines = items[product.id] ?? [];
              const hasVariants = product.variants.length > 0;
              return (
                <Card
                  key={product.id}
                  className="gap-2 rounded-lg p-2.5 lg:rounded-xl lg:p-4"
                >
                  <div className="flex items-center gap-2.5">
                    <ProductThumb src={product.imageUrl} />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-body-sm font-extrabold wrap-break-word">
                        {product.name}
                      </h3>
                      <p className="text-caption text-muted-foreground">
                        {rupiah(product.price)}
                      </p>
                    </div>
                    {!lines.length ? (
                      <Button
                        size="md"
                        variant="outline"
                        className="text-accent-foreground border-primary px-3"
                        aria-label={`Tambah ${product.name}`}
                        onClick={() => addSelection(product)}
                      >
                        + Tambah
                      </Button>
                    ) : (
                      !hasVariants && (
                        <QuantityControl
                          label={product.name}
                          quantity={lines[0].quantity}
                          onChange={(delta) =>
                            changeQuantity(product.id, lines[0].id, delta)
                          }
                        />
                      )
                    )}
                  </div>
                  {hasVariants &&
                    lines.map((line, index) => (
                      <fieldset
                        key={line.id}
                        className="min-w-0 space-y-2 rounded-md border px-2.5 pb-2.5"
                      >
                        <legend className="text-label px-1 font-extrabold">
                          Pilihan {index + 1}
                        </legend>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-body-sm text-foreground-secondary">
                            Jumlah varian ini
                          </span>
                          <QuantityControl
                            label={`${product.name} pilihan ${index + 1}`}
                            quantity={line.quantity}
                            onChange={(delta) =>
                              changeQuantity(product.id, line.id, delta)
                            }
                          />
                        </div>
                        <VariantPicker
                          product={product}
                          group={`standalone-${line.id}`}
                          selected={line.options}
                          onChange={(typeName, value) =>
                            updateSelection(product.id, line.id, (current) => ({
                              ...current,
                              options: {
                                ...current.options,
                                [typeName]: value,
                              },
                            }))
                          }
                        />
                      </fieldset>
                    ))}
                  {hasVariants && lines.length > 0 && (
                    <Button
                      size="md"
                      variant="outline"
                      aria-label={`Tambah varian lain untuk ${product.name}`}
                      onClick={() => addSelection(product)}
                    >
                      + Tambah varian lain
                    </Button>
                  )}
                </Card>
              );
            })}
          </section>
        </div>
        <aside className="lg:sticky lg:top-8">
          <TotalBar total={total} summary={summary("Pesanan kamu", true)}>
            <div className="flex min-w-0 flex-1 flex-col gap-1 lg:flex-none">
              <Button
                size="lg"
                className="w-full lg:h-12 lg:py-0"
                disabled={!canContinue || isOwner}
                title={
                  isOwner ? "PIC tidak bisa memesan dari PO sendiri" : undefined
                }
                onClick={() => goToDetails(true)}
              >
                Lanjut
              </Button>
              {/* Sudah ada merch dipilih tapi variannya belum lengkap. */}
              {total > 0 && !canContinue && !isOwner && (
                <p
                  role="status"
                  className="text-caption text-warning text-center font-semibold"
                >
                  Pilih varian dulu
                </p>
              )}
            </div>
          </TotalBar>
        </aside>
      </BuyerColumns>
    </div>
  );
}
