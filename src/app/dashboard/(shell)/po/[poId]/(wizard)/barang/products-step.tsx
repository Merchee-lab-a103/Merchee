"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  ImagePlusIcon,
  PlusIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { DiscardButton } from "@/components/discard-button";
import { EditorCard } from "@/components/editor-card";
import { FileRow } from "@/components/file-row";
import { ItemRow } from "@/components/item-row";
import { LoadError } from "@/components/load-failed";
import { MoneyInput } from "@/components/money-input";
import { ProductThumb } from "@/components/product-thumb";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import {
  createProduct,
  deleteProduct,
  listPackages,
  listProducts,
  updateProduct,
  uploadFile,
} from "@/lib/api/endpoints";
import type { Product } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { rupiah } from "@/lib/format";
import { isLegacyUpload, shrinkImage } from "@/lib/files";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { ListSkeleton, usePo } from "../../po-context";
import { BulkAdd } from "./bulk-add";

const PRESET_TYPES = ["Ukuran", "Warna", "Lengan", "Model"];
const MAX_DESIGN_BYTES = 20 * 1024 * 1024;

type Variant = { typeName: string; options: string[] };
type Draft = {
  name: string;
  price: number | null;
  imageUrl: string | null;
  designFileUrl: string | null;
  designFileName: string | null;
  designFileSize: number | null;
  variants: Variant[];
};

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

function toDraft(p?: Product): Draft {
  return {
    name: p?.name ?? "",
    price: p?.price ?? null,
    imageUrl: p?.imageUrl ?? null,
    designFileUrl: p?.designFileUrl ?? null,
    designFileName: p?.designFileName ?? null,
    designFileSize: p?.designFileSize ?? null,
    variants: (p?.variants ?? []).map(({ typeName, options }) => ({
      typeName,
      options,
    })),
  };
}

/** Keterangan konfirmasi hapus kalau barang masih dipakai di paket. */
function inPackagesText(name: string, packages: string[]) {
  if (!packages.length) return undefined;
  return (
    <>
      {name} ada di paket:{" "}
      {packages.map((p, i) => (
        <Fragment key={p}>
          {i > 0 && ", "}
          <b className="text-accent-foreground font-extrabold">{p}</b>
        </Fragment>
      ))}
      . Kalau dihapus, {name} juga dikeluarkan dari paket tersebut.
    </>
  );
}

/** Satu baris per jenis varian ("Ukuran: S, M, L"), atau "Tanpa varian". */
export function variantSummary(variants: Variant[]) {
  return variants.length
    ? variants.map((v) => `${v.typeName}: ${v.options.join(", ")}`)
    : ["Tanpa varian"];
}

export function ProductsStep() {
  const { poId } = useParams<{ poId: string }>();
  // Setelah PO dibuka, barang hanya bisa dilihat.
  const readOnly = usePo().po.status !== "DRAFT";
  const { data, error, reload } = useApi(`products:${poId}`, () =>
    listProducts(poId),
  );
  // Dipakai konfirmasi hapus: barang di paket ikut dikeluarkan dari paketnya.
  const packages = useApi(`packages:${poId}`, () => listPackages(poId));
  // Cuma satu kartu yang terbuka. "new" = kartu barang baru.
  const [open, setOpen] = useState<string | null>(null);
  // Biar barang baru tetap kelihatan selama daftar dimuat ulang.
  const [created, setCreated] = useState<Product | null>(null);
  // Barang yang sudah tersimpan dari kartu baru yang masih terbuka. Kartunya tidak
  // dipasang ulang (isian & fokus tetap), dan barisnya disembunyikan dari daftar.
  const [draftId, setDraftId] = useState<string | null>(null);
  // Saat belum ada barang, kartu baru langsung terbuka, sampai ditutup sekali.
  const [autoNewClosed, setAutoNewClosed] = useState(false);
  // Status terbaru kartu baru untuk penyimpanan yang selesai belakangan.
  const newCardOpen = useRef(false);
  const show = (id: string) => {
    setOpen(id);
    setDraftId(null);
  };
  const hide = (id: string) => {
    setOpen((o) => (o === id ? null : o));
    if (id !== "new") return;
    // Langsung, tanpa menunggu render: simpanan yang baru selesai tidak boleh membukanya lagi.
    newCardOpen.current = false;
    setDraftId(null);
    setAutoNewClosed(true);
  };

  const loaded = data ?? [];
  const all =
    created && !loaded.some((p) => p.id === created.id)
      ? [...loaded, created]
      : loaded;
  const products = all.filter((p) => p.id !== draftId);
  const draftProduct = all.find((p) => p.id === draftId);
  const newOpen =
    !readOnly &&
    (open === "new" ||
      (open === null && !autoNewClosed && products.length === 0));
  useEffect(() => {
    newCardOpen.current = newOpen;
  });

  if (error)
    return <LoadError error={error} title="PO gagal dimuat" onRetry={reload} />;
  if (!data) return <ListSkeleton />;
  const addButton = { onClick: () => show("new"), disabled: readOnly };

  return (
    <section className="flex flex-col gap-3.5 md:max-w-235">
      <div className="hidden items-center justify-between md:flex">
        <h2 className="text-h4">Barang</h2>
        <div className="flex gap-2.5">
          <BulkAdd poId={poId} disabled={readOnly} onAdded={reload} />
          <Button variant="outline" size="md" {...addButton}>
            + Tambah barang
          </Button>
        </div>
      </div>

      {products.map((p) =>
        open === p.id ? (
          <ProductEditor
            key={p.id}
            poId={poId}
            product={p}
            onSaved={reload}
            onClose={() => hide(p.id)}
            packageNames={(packages.data ?? [])
              .filter((pkg) => pkg.items.some((i) => i.productId === p.id))
              .map((pkg) => pkg.name)}
            onPackagesStale={packages.reload}
            onDeleted={() => {
              setCreated((c) => (c?.id === p.id ? null : c));
              hide(p.id);
              reload();
              packages.reload();
            }}
          />
        ) : (
          <ProductRow
            key={p.id}
            product={p}
            onEdit={() => show(p.id)}
            disabled={readOnly}
          />
        ),
      )}
      {newOpen && (
        <ProductEditor
          key="new"
          poId={poId}
          product={draftProduct}
          onSaved={(p) => {
            setCreated(p);
            // Jangan dibuka lagi kalau kartunya sudah ditutup waktu masih menyimpan.
            if (newCardOpen.current) setDraftId(p.id);
            reload();
          }}
          onClose={() => hide("new")}
          onDiscard={() => hide("new")}
          onDeleted={() => {
            setCreated(null);
            hide("new");
            reload();
          }}
        />
      )}

      <Button variant="dashed" size="lg" className="md:hidden" {...addButton}>
        + Tambah barang
      </Button>
      <BulkAdd
        poId={poId}
        disabled={readOnly}
        onAdded={reload}
        className="h-12 md:hidden"
      />
    </section>
  );
}

function ProductRow({
  product,
  onEdit,
  disabled,
}: {
  product: Product;
  onEdit: () => void;
  disabled?: boolean;
}) {
  return (
    <ItemRow
      thumb={<ProductThumb src={product.imageUrl} className="max-md:size-11" />}
      title={product.name}
      subtitle={variantSummary(product.variants)}
      value={rupiah(product.price)}
      onEdit={onEdit}
      disabled={disabled}
    />
  );
}

function ProductEditor({
  poId,
  product,
  onSaved,
  onClose,
  onDiscard,
  packageNames = [],
  onPackagesStale,
  onDeleted,
}: {
  poId: string;
  product?: Product;
  onSaved: (product: Product) => void;
  onClose: () => void;
  /** Khusus kartu baru: buang isian tanpa menyimpan. */
  onDiscard?: () => void;
  /** Paket yang memakai barang ini. */
  packageNames?: string[];
  onPackagesStale?: () => void;
  onDeleted?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [draft, setDraft] = useState(() => toDraft(product));
  // Nilai terbaru untuk handler async (upload, blur), tanpa menunggu render.
  const latest = useRef(draft);
  const dirty = useRef(false);
  const productId = useRef(product?.id);
  const creating = useRef(false);
  const [invalid, setInvalid] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileTooBig, setFileTooBig] = useState(false);
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [newVariant, setNewVariant] = useState(false);
  // Isi form "Jenis varian baru" yang belum di-"Tambah varian"; ikut tersimpan lewat "Simpan".
  const variantDraft = useRef<VariantDraft>(EMPTY_VARIANT_DRAFT);
  const [variantIncomplete, setVariantIncomplete] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const designInput = useRef<HTMLInputElement>(null);

  /**
   * `true` kalau tersimpan (atau sedang dibuat oleh simpanan sebelumnya).
   */
  async function save(next: Draft, explicit = false) {
    if (!next.name.trim() || !next.price) {
      if (explicit) setInvalid(true);
      return false;
    }
    setInvalid(false);
    if (creating.current) return true;
    dirty.current = false;
    const body = { ...next, name: next.name.trim(), price: next.price };
    const id = productId.current;
    if (!id) creating.current = true;
    try {
      const saved = id
        ? await updateProduct(poId, id, body)
        : await createProduct(poId, body);
      productId.current = saved.id;
      onSaved(saved);
      return true;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(() => save(latest.current));
      return false;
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

  function blur() {
    if (dirty.current) save(latest.current);
  }

  // "Simpan": tunggu tersimpan, lalu tutup. Kalau belum lengkap atau gagal, kartu tetap terbuka.
  // Klik di luar kartu sengaja tidak berbuat apa-apa.
  async function finish() {
    const { variant, started } = variantDraft.current;
    if (started && !variant) {
      setVariantIncomplete(true);
      return;
    }
    if (variant) {
      change({ variants: [...latest.current.variants, variant] }, false);
      closeNewVariant();
    }
    if (dirty.current || !productId.current)
      if (!(await save(latest.current, true))) return;
    onClose();
  }

  function closeNewVariant() {
    variantDraft.current = EMPTY_VARIANT_DRAFT;
    setVariantIncomplete(false);
    setNewVariant(false);
  }

  async function upload(file: File, kind: "image" | "design") {
    if (kind === "design" && file.size > MAX_DESIGN_BYTES) {
      setFileTooBig(true);
      return;
    }
    setFileTooBig(false);
    setUploading(true);
    try {
      // Foto barang diperkecil dulu supaya cepat dimuat di halaman pembeli.
      const f = await uploadFile(
        kind === "image" ? await shrinkImage(file) : file,
        poId,
        kind === "image" ? "PRODUCT_IMAGE" : "DESIGN",
      );
      change(
        kind === "image"
          ? { imageUrl: f.fileUrl }
          : {
              designFileUrl: f.fileUrl,
              designFileName: f.fileName,
              designFileSize: f.fileSize,
            },
      );
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(() => upload(file, kind));
    } finally {
      setUploading(false);
    }
  }

  // Barang yang ada di paket dihapus pakai force (sudah dikonfirmasi lewat pop-up).
  async function remove() {
    const id = productId.current;
    if (!id) return;
    setDeleting(true);
    try {
      await deleteProduct(poId, id, packageNames.length > 0);
      setConfirming(false);
      onDeleted?.();
    } catch (e) {
      setDeleting(false);
      if (e instanceof ApiError && e.status === 401) return;
      // Daftar paket di layar ketinggalan; muat ulang biar konfirmasinya menyebut paketnya.
      if (e instanceof ApiError && e.code === "PRODUCT_IN_PACKAGE")
        onPackagesStale?.();
      else toastSaveFailed(remove);
    }
  }

  function addOption(index: number, option: string) {
    const variants = latest.current.variants.map((v, i) =>
      i === index && !v.options.some((o) => same(o, option))
        ? { ...v, options: [...v.options, option] }
        : v,
    );
    change({ variants });
  }

  // Pilihan terakhir dihapus = jenis variannya ikut dihapus.
  function removeOption(index: number, option: string) {
    const variants = latest.current.variants
      .map((v, i) =>
        i === index
          ? { ...v, options: v.options.filter((o) => o !== option) }
          : v,
      )
      .filter((v) => v.options.length > 0);
    if (variants.length < latest.current.variants.length) setAddingTo(null);
    change({ variants });
  }

  function removeVariant(index: number) {
    setAddingTo(null);
    change({
      variants: latest.current.variants.filter((_, i) => i !== index),
    });
  }

  return (
    <EditorCard className="grid grid-cols-[5.5rem_1fr] items-start gap-x-3 gap-y-4 md:grid-cols-[7.75rem_1fr_16.75rem] md:gap-x-4 md:gap-y-4.5">
      {onDiscard && !product && <DiscardButton onClick={onDiscard} />}
      <button
        type="button"
        aria-label="Foto barang"
        disabled={uploading}
        onClick={() => photoInput.current?.click()}
        className="md:row-span-4 md:mr-2"
      >
        <ProductThumb
          src={isLegacyUpload(draft.imageUrl) ? null : draft.imageUrl}
          placeholder={
            <ImagePlusIcon className="text-foreground-secondary size-6 md:size-8" />
          }
          className="hover:ring-ring size-22 rounded-lg hover:ring-4 md:size-31"
        />
      </button>
      <input
        ref={photoInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file, "image");
          e.target.value = "";
        }}
      />

      <div className="flex flex-col gap-1.5 self-end md:self-start">
        {isLegacyUpload(draft.imageUrl) && (
          <p className="text-warning text-label">Unggah ulang foto barang.</p>
        )}
        <Label htmlFor="product-name" required>
          Nama barang
        </Label>
        <Input
          id="product-name"
          value={draft.name}
          aria-invalid={invalid && !draft.name.trim()}
          onChange={(e) => change({ name: e.target.value }, false)}
          onBlur={blur}
          className="text-h6 h-12.5 md:text-[20px] md:font-extrabold"
        />
      </div>
      <div className="col-span-2 flex flex-col gap-1.5 md:col-span-1">
        <Label htmlFor="product-price" required>
          Harga satuan
        </Label>
        <MoneyInput
          id="product-price"
          value={draft.price}
          aria-invalid={invalid && !draft.price}
          onValueChange={(price) => change({ price }, false)}
          onBlur={blur}
          className="text-h6 text-accent-foreground h-12.5 md:text-[20px] md:font-extrabold"
        />
      </div>

      {invalid && (
        <FieldError className="col-span-2">
          Nama dan harga wajib diisi.
        </FieldError>
      )}

      <div className="col-span-2 flex flex-col gap-2.5">
        {draft.variants.map((v, i) => (
          <div
            key={v.typeName}
            className="flex flex-col gap-2 md:flex-row md:items-center"
          >
            <span className="text-body-sm shrink-0 font-bold md:w-18">
              {v.typeName}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {v.options.map((o) => (
                <Tag key={o} onRemove={() => removeOption(i, o)}>
                  {o}
                </Tag>
              ))}
              {addingTo === i ? (
                <OptionInput
                  autoFocus
                  onAdd={(o) => addOption(i, o)}
                  onBlur={() => setAddingTo(null)}
                />
              ) : (
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Tambah pilihan ${v.typeName}`}
                  onClick={() => setAddingTo(i)}
                  className="text-accent-foreground border-[#9db2ea] max-md:size-10 max-md:border-dashed"
                >
                  <PlusIcon className="size-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Hapus jenis ${v.typeName}`}
                title={`Hapus jenis ${v.typeName}`}
                onClick={() => removeVariant(i)}
                className="text-foreground-secondary hover:text-destructive"
              >
                <Trash2Icon className="size-4" />
              </Button>
            </div>
          </div>
        ))}

        {newVariant ? (
          <>
            <NewVariant
              existing={draft.variants}
              onAdd={(v) => {
                change({ variants: [...latest.current.variants, v] });
                closeNewVariant();
              }}
              onCancel={closeNewVariant}
              onDraft={(d) => {
                variantDraft.current = d;
                if (!d.started || d.variant) setVariantIncomplete(false);
              }}
            />
            {variantIncomplete && (
              <FieldError>
                Lengkapi varian baru (nama jenis dan minimal satu pilihan) atau
                klik Batal.
              </FieldError>
            )}
          </>
        ) : (
          <Button
            variant="link"
            className="text-body-sm self-start"
            onClick={() => setNewVariant(true)}
          >
            + Jenis varian
          </Button>
        )}
      </div>

      <div className="col-span-2 flex flex-col gap-2 border-t border-[#e8eefb] pt-4.25">
        <Label>Desain untuk vendor</Label>
        {isLegacyUpload(draft.designFileUrl) && (
          <p className="text-warning text-label">Unggah ulang berkas desain.</p>
        )}
        {draft.designFileUrl ? (
          <FileRow
            name={draft.designFileName ?? ""}
            size={draft.designFileSize}
            actions={
              <>
                <Button
                  variant="outline"
                  size="md"
                  disabled={uploading}
                  onClick={() => designInput.current?.click()}
                >
                  Ganti
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Hapus desain"
                  className="bg-card hidden md:inline-flex"
                  onClick={() =>
                    change({
                      designFileUrl: null,
                      designFileName: null,
                      designFileSize: null,
                    })
                  }
                >
                  <XIcon className="size-4.5" />
                </Button>
              </>
            }
          />
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={() => designInput.current?.click()}
            className="bg-muted border-input flex flex-col items-center justify-center gap-1 rounded-[14px] border border-dashed p-4.5 md:flex-row md:gap-3 md:border-solid"
          >
            <span className="text-primary text-body-sm flex items-center gap-1.5 font-bold">
              <UploadIcon className="size-4" />
              Unggah file desain
            </span>
            <span
              className={cn(
                "text-label text-muted-foreground",
                fileTooBig && "text-destructive font-semibold",
              )}
            >
              PDF, PNG, atau AI · maks 20 MB
            </span>
          </button>
        )}
        <input
          ref={designInput}
          type="file"
          accept=".pdf,.png,.ai,application/pdf,image/png"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload(file, "design");
            e.target.value = "";
          }}
        />
      </div>

      <div className="col-span-2 flex justify-end gap-2.5 md:col-start-2">
        {/* Belum tersimpan: Hapus cukup membuang isian. Sudah tersimpan: konfirmasi dulu. */}
        <Button
          variant="destructive"
          size="md"
          disabled={uploading}
          onClick={() => (product ? setConfirming(true) : onDiscard?.())}
        >
          <Trash2Icon className="size-4" />
          Hapus
        </Button>
        {product && (
          <>
            <ConfirmDialog
              open={confirming}
              onOpenChange={setConfirming}
              title={`Hapus barang ${product.name}?`}
              description={inPackagesText(product.name, packageNames)}
              confirmLabel="Hapus"
              pending={deleting}
              onConfirm={remove}
            />
          </>
        )}
        <Button size="md" disabled={uploading} onClick={finish}>
          Simpan
        </Button>
      </div>
    </EditorCard>
  );
}

function OptionInput({
  onAdd,
  onBlur,
  onDraft,
  autoFocus,
}: {
  onAdd: (option: string) => void;
  onBlur?: () => void;
  /** Teks yang sedang diketik (belum di-Enter). */
  onDraft?: (value: string) => void;
  autoFocus?: boolean;
}) {
  const [value, setValueState] = useState("");
  const setValue = (next: string) => {
    setValueState(next);
    onDraft?.(next);
  };
  const commit = () => {
    if (value.trim()) onAdd(value.trim());
    setValue("");
  };
  return (
    <Input
      autoFocus={autoFocus}
      value={value}
      placeholder="Ketik pilihan, Enter"
      onChange={(e) => setValue(e.target.value)}
      // Klik di luar kolom juga menyimpan pilihan, tidak wajib Enter.
      onBlur={() => {
        commit();
        onBlur?.();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        commit();
      }}
      className="text-body-sm h-11 w-full rounded-full px-4 font-medium md:w-42.5"
    />
  );
}

type VariantDraft = {
  /** Varian lengkap yang siap disimpan, atau `null` kalau belum lengkap. */
  variant: Variant | null;
  /** Sudah ada yang diisi di form. */
  started: boolean;
};
const EMPTY_VARIANT_DRAFT: VariantDraft = { variant: null, started: false };

function NewVariant({
  existing,
  onAdd,
  onCancel,
  onDraft,
}: {
  existing: Variant[];
  onAdd: (variant: Variant) => void;
  onCancel: () => void;
  /** Isi form saat ini, supaya "Simpan" di kartu barang ikut menyimpannya. */
  onDraft: (draft: VariantDraft) => void;
}) {
  // Jenis dipilih dari tombol preset ATAU diketik di "Lainnya", tidak keduanya.
  const [preset, setPreset] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const typeName = preset ?? custom;
  const [options, setOptions] = useState<string[]>([]);
  // Pilihan yang masih diketik ikut dihitung, jadi tidak wajib menekan Enter dulu.
  const [pending, setPending] = useState("");
  const taken = (name: string) => existing.some((v) => same(v.typeName, name));
  const presets = PRESET_TYPES.filter((p) => !taken(p));
  const allOptions =
    pending.trim() && !options.some((o) => same(o, pending))
      ? [...options, pending.trim()]
      : options;
  const valid = typeName.trim() && !taken(typeName) && allOptions.length > 0;

  const report = useRef(onDraft);
  useEffect(() => {
    report.current = onDraft;
  });
  // Kunci teks supaya efek hanya jalan saat isi pilihan benar-benar berubah.
  const optionKey = JSON.stringify(allOptions);
  useEffect(() => {
    report.current({
      variant: valid
        ? {
            typeName: typeName.trim(),
            options: JSON.parse(optionKey) as string[],
          }
        : null,
      started: Boolean(typeName.trim()) || optionKey !== "[]",
    });
  }, [typeName, optionKey, valid]);

  return (
    <fieldset className="border-primary bg-muted md:bg-card flex flex-col gap-3.5 rounded-lg border p-4 md:p-4.5">
      <legend className="text-label text-accent-foreground px-1.5 font-bold">
        Jenis varian baru
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        {presets.map((p) => (
          <Button
            key={p}
            variant="outline"
            size="md"
            aria-pressed={preset === p}
            onClick={() => {
              setPreset(p);
              setCustom("");
            }}
            className="aria-pressed:border-primary aria-pressed:bg-accent"
          >
            {p}
          </Button>
        ))}
        <span className="text-label text-muted-foreground">Lainnya:</span>
        <Input
          value={custom}
          placeholder="Contoh: Bahan"
          aria-label="Nama jenis varian"
          onChange={(e) => {
            setCustom(e.target.value);
            setPreset(null);
          }}
          className="text-body-sm h-11 w-full md:w-37.5"
        />
      </div>
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
        <span className="text-body-sm font-bold">Pilihan</span>
        <div className="flex flex-wrap items-center gap-2">
          {options.map((o) => (
            <Tag
              key={o}
              onRemove={() => setOptions(options.filter((x) => x !== o))}
            >
              {o}
            </Tag>
          ))}
          <OptionInput
            onAdd={(o) =>
              !options.some((x) => same(x, o)) && setOptions([...options, o])
            }
            onDraft={setPending}
          />
        </div>
      </div>
      {/* Tambah varian di pojok kanan, Batal di kirinya. */}
      <div className="flex justify-end gap-2.5">
        <Button
          variant="outline"
          size="md"
          className="max-md:flex-1"
          onClick={onCancel}
        >
          Batal
        </Button>
        <Button
          size="md"
          disabled={!valid}
          className="max-md:flex-1"
          onClick={() =>
            onAdd({ typeName: typeName.trim(), options: allOptions })
          }
        >
          Simpan varian
        </Button>
      </div>
    </fieldset>
  );
}
