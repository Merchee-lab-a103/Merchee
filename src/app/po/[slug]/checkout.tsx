"use client";

import { ArrowLeftIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { ProductThumb } from "@/components/product-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, apiFetch } from "@/lib/api/client";
import type { BuyerCatalog, BuyerProduct } from "@/lib/buyer-orders";
import { rupiah, shortDateTime } from "@/lib/format";

import {
  BuyerBrand,
  BuyerColumns,
  OrderSummary,
  summaryOptions,
  TotalBar,
} from "./buyer-ui";

type Options = Record<string, string>;
type StandaloneSelection = { quantity: number; options: Options };

function VariantPicker({
  product,
  group,
  selected,
  onChange,
  showProductName,
}: {
  product: BuyerProduct;
  group: string;
  selected: Options;
  onChange: (typeName: string, value: string) => void;
  showProductName?: boolean;
}) {
  return product.variants.map(({ id, typeName, options }) => (
    <fieldset key={id} className="min-w-0 space-y-1.5">
      <legend className="text-body-sm font-extrabold">
        {typeName}{" "}
        <span className={showProductName ? undefined : "sr-only"}>
          {product.name}
        </span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option} className="min-w-11 flex-1">
            <input
              type="radio"
              name={`${group}-${id}`}
              value={option}
              checked={
                Object.hasOwn(selected, typeName) &&
                selected[typeName] === option
              }
              onChange={() => onChange(typeName, option)}
              className="peer sr-only"
            />
            <span className="border-input bg-card text-body-sm peer-checked:bg-primary peer-checked:border-primary peer-checked:text-primary-foreground peer-checked:shadow-button peer-focus-visible:ring-ring flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-1.5 py-1.5 text-center font-extrabold wrap-anywhere peer-focus-visible:ring-4">
              {option}
            </span>
          </label>
        ))}
      </div>
      {typeName.trim().toLowerCase() === "ukuran" && (
        <Button
          size="md"
          variant="ghost"
          disabled
          className="text-primary min-h-11 justify-start px-0"
          title="Tabel ukuran belum tersedia"
        >
          Lihat tabel ukuran
        </Button>
      )}
    </fieldset>
  ));
}

export function Checkout({
  catalog,
  initialName,
  daysLeft,
}: {
  catalog: BuyerCatalog;
  initialName: string;
  daysLeft: number;
}) {
  const router = useRouter();
  const buyerPath = `/po/${encodeURIComponent(catalog.publicSlug)}`;
  const [packageId, setPackageId] = useState<string | null>(null);
  const [packageOptions, setPackageOptions] = useState<Record<string, Options>>(
    {},
  );
  const [items, setItems] = useState<Record<string, StandaloneSelection>>({});
  const [details, setDetails] = useState(false);
  const [fullName, setFullName] = useState(initialName);
  const [subsectionId, setSubsectionId] = useState("");
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);

  const selectedPackage = catalog.packages.find((pkg) => pkg.id === packageId);
  const standalone = catalog.products.flatMap((product) => {
    const selected = items[product.id];
    return selected ? [{ product, ...selected }] : [];
  });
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

  function changeQuantity(productId: string, delta: number) {
    setItems((current) => {
      const line = current[productId];
      const quantity = (line?.quantity ?? 0) + delta;
      const next = { ...current };
      if (quantity > 0)
        next[productId] = { quantity, options: line?.options ?? {} };
      else delete next[productId];
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !canContinue) return;
    setError(null);
    if (!fullName.trim()) {
      setError({ code: "INVALID_NAME", message: "Isi nama lengkap kamu." });
      return;
    }
    if (!subsectionId) {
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
            subsectionId,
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

  const summary = (
    <OrderSummary
      title="Pesanan"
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
      standalone={standalone.map(({ product, options, quantity }) => ({
        id: product.id,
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
          <div
            aria-label="Langkah 2 dari 3"
            role="img"
            className="mb-3 flex gap-1.5 lg:max-w-64"
          >
            <span className="bg-primary h-1 flex-1 rounded-full" />
            <span className="bg-primary h-1 flex-1 rounded-full" />
            <span className="bg-border h-1 flex-1 rounded-full" />
          </div>
          <h1 className="text-h1-mobile lg:text-h1">Data kamu</h1>
        </div>
        <BuyerColumns>
          <Card className="gap-3 p-4 lg:gap-5 lg:p-6">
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
            <Field>
              <FieldLabel htmlFor="buyer-subsection">Bidang</FieldLabel>
              <select
                id="buyer-subsection"
                value={subsectionId}
                onChange={(event) => {
                  setSubsectionId(event.target.value);
                  if (
                    error?.code === "INVALID_SUBSECTION" &&
                    event.target.value
                  )
                    setError(null);
                }}
                required
                disabled={!catalog.subsections.length}
                aria-invalid={error?.code === "INVALID_SUBSECTION"}
                aria-describedby={
                  error?.code === "INVALID_SUBSECTION"
                    ? "buyer-subsection-error"
                    : undefined
                }
                className="border-input bg-card text-body-lg focus-visible:border-primary focus-visible:ring-ring aria-invalid:border-destructive h-12 w-full min-w-0 rounded-md border px-3.5 font-semibold outline-none focus-visible:ring-4 disabled:opacity-60"
              >
                <option value="">Pilih bidang</option>
                {catalog.subsections.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              {!catalog.subsections.length && (
                <FieldError>Bidang belum disiapkan oleh panitia.</FieldError>
              )}
              {error?.code === "INVALID_SUBSECTION" && (
                <FieldError id="buyer-subsection-error">
                  {error.message}
                </FieldError>
              )}
            </Field>
          </Card>
          <aside className="space-y-4 lg:sticky lg:top-8">
            {summary}
            {error &&
              !["INVALID_NAME", "INVALID_SUBSECTION"].includes(error.code) && (
                <FieldError>{error.message}</FieldError>
              )}
            <TotalBar total={total}>
              <Button
                type="submit"
                size="lg"
                disabled={saving || !catalog.subsections.length}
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
        <BuyerBrand>{catalog.organization.name}</BuyerBrand>
        <h1 className="text-h1-mobile lg:text-h1">Pesan merch staff</h1>
        <p className="text-body-sm text-foreground-secondary wrap-break-word">
          {catalog.title}
          <span className="block">
            Tutup <strong>{shortDateTime(catalog.orderDeadline!)}</strong> ·{" "}
            {daysLeft} hari lagi
          </span>
        </p>
      </header>
      <BuyerColumns>
        <div className="min-w-0 space-y-4 lg:space-y-6">
          {catalog.packages.map((pkg) => (
            <Card key={pkg.id} className="gap-3 p-3 lg:p-5">
              <ProductThumb
                src={pkg.imageUrl}
                className="aspect-[2/1] h-auto w-full rounded-lg lg:aspect-[3/1]"
              />
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <h2 className="text-h5 min-w-0 wrap-break-word">{pkg.name}</h2>
                <p className="text-h5 text-accent-foreground">
                  {rupiah(pkg.packagePrice)}
                </p>
              </div>
              <p className="text-body-sm text-muted-foreground -mt-2">
                {pkg.items
                  .map(({ product, quantity }) =>
                    quantity > 1
                      ? `${product.name} × ${quantity}`
                      : product.name,
                  )
                  .join(" + ")}
              </p>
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
              <Button
                size="md"
                variant="outline"
                disabled={!pkg.selectable}
                onClick={() => {
                  setPackageId(pkg.id === packageId ? null : pkg.id);
                  setPackageOptions({});
                }}
              >
                {pkg.id === packageId ? "Hapus paket" : "Pilih paket"}
              </Button>
              {!pkg.selectable && (
                <p className="text-body-sm text-muted-foreground">
                  Pilihan varian paket ini belum tersedia.
                </p>
              )}
            </Card>
          ))}
          <section className="space-y-2 xl:grid xl:grid-cols-2 xl:gap-3 xl:space-y-0">
            <h2 className="text-title xl:col-span-2">Beli satuan</h2>
            {!catalog.products.length && (
              <p className="text-body-sm text-muted-foreground">
                Belum ada merch untuk dipesan.
              </p>
            )}
            {catalog.products.map((product) => {
              const line = items[product.id];
              return (
                <Card key={product.id} className="gap-2 rounded-lg p-2.5">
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
                    {line ? (
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={`Kurangi ${product.name}`}
                          onClick={() => changeQuantity(product.id, -1)}
                        >
                          −
                        </Button>
                        <span className="text-label font-bold">
                          {line.quantity}
                        </span>
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={`Tambah ${product.name}`}
                          onClick={() => changeQuantity(product.id, 1)}
                        >
                          +
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="md"
                        variant="outline"
                        className="text-accent-foreground border-primary px-3"
                        aria-label={`Tambah ${product.name}`}
                        onClick={() => changeQuantity(product.id, 1)}
                      >
                        + Tambah
                      </Button>
                    )}
                  </div>
                  {line && (
                    <VariantPicker
                      product={product}
                      group={product.id}
                      selected={line.options}
                      onChange={(typeName, value) =>
                        setItems((current) => ({
                          ...current,
                          [product.id]: {
                            ...current[product.id],
                            options: {
                              ...current[product.id].options,
                              [typeName]: value,
                            },
                          },
                        }))
                      }
                    />
                  )}
                </Card>
              );
            })}
          </section>
        </div>
        <aside className="lg:sticky lg:top-8 lg:space-y-4">
          {(selectedPackage || standalone.length > 0) && (
            <div className="hidden lg:block">{summary}</div>
          )}
          <TotalBar total={total}>
            <Button
              size="lg"
              className="min-w-0 flex-1 lg:h-12 lg:flex-none lg:py-0"
              disabled={!canContinue}
              onClick={() => goToDetails(true)}
            >
              Lanjut
            </Button>
          </TotalBar>
        </aside>
      </BuyerColumns>
    </div>
  );
}
