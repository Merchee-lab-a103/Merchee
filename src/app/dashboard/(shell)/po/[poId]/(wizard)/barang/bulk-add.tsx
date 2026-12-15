"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlusIcon, PlusIcon, XIcon } from "lucide-react";

import { MoneyInput } from "@/components/money-input";
import { ProductThumb } from "@/components/product-thumb";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { createProduct, uploadFile } from "@/lib/api/endpoints";
import { shrinkImage } from "@/lib/files";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_FILES = 20;

type Row = {
  key: string;
  file: File;
  preview: string;
  name: string;
  price: number | null;
  /** Pesan kalau barang ini gagal tersimpan. */
  error?: string;
};

/** "kaos_hitam-panjang.jpg" → "Kaos hitam panjang" */
export function nameFromFile(fileName: string) {
  const base = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base && base[0].toUpperCase() + base.slice(1);
}

/**
 * "Unggah beberapa foto": tiap foto jadi satu barang. 
 */
export function BulkAdd({
  poId,
  disabled,
  onAdded,
  className,
}: {
  poId: string;
  disabled?: boolean;
  onAdded: () => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [skipped, setSkipped] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const saving = progress !== null;
  // Pratinjau dilepas saat komponen hilang.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const release = (row: Row) => {
    URL.revokeObjectURL(row.preview);
    previews.current.delete(row.preview);
  };

  function add(files: File[]) {
    const images = files.filter((f) => IMAGE_TYPES.includes(f.type));
    const room = MAX_FILES - rows.length;
    const taken = images.slice(0, Math.max(0, room));
    setSkipped(
      images.length > taken.length
        ? `Maksimal ${MAX_FILES} foto sekaligus.`
        : images.length < files.length
          ? "Sebagian berkas dilewati karena bukan foto (JPG, PNG, WebP, GIF)."
          : null,
    );
    const added = taken.map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      return {
        key: preview,
        file,
        preview,
        name: nameFromFile(file.name),
        price: null,
      };
    });
    setRows((all) => [...all, ...added]);
    if (added.length) setOpen(true);
  }

  function update(key: string, patch: Partial<Row>) {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function remove(row: Row) {
    release(row);
    setRows((all) => all.filter((r) => r.key !== row.key));
  }

  function close() {
    if (saving) return;
    rows.forEach(release);
    setRows([]);
    setInvalid(false);
    setSkipped(null);
    setOpen(false);
  }

  async function saveAll() {
    if (rows.some((r) => !r.name.trim() || !r.price)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setRows((all) => all.map((r) => ({ ...r, error: undefined })));
    setProgress(0);
    const failed: Row[] = [];
    let added = 0;
    for (const [i, row] of rows.entries()) {
      setProgress(i);
      try {
        // Diperkecil dulu seperti foto barang biasa.
        const image = await uploadFile(
          await shrinkImage(row.file),
          poId,
          "PRODUCT_IMAGE",
        );
        await createProduct(poId, {
          name: row.name.trim(),
          price: row.price!,
          imageUrl: image.fileUrl,
          variants: [],
        });
        added++;
        release(row);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          setProgress(null);
          return;
        }
        failed.push({
          ...row,
          error:
            e instanceof ApiError && e.status < 500
              ? e.message
              : "Belum tersimpan. Coba lagi.",
        });
      }
    }
    setProgress(null);
    if (added) {
      onAdded();
      toast.add({ title: `${added} barang ditambahkan`, type: "success" });
    }
    setRows(failed);
    if (!failed.length) {
      setSkipped(null);
      setOpen(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="md"
        disabled={disabled}
        onClick={() => input.current?.click()}
        className={className}
      >
        <ImagePlusIcon />
        Tambah beberapa barang
      </Button>
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        multiple
        hidden
        onChange={(e) => {
          add([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />

      <ResponsiveSheet
        open={open}
        onOpenChange={(next) => !next && close()}
        title="Tambah beberapa barang"
        description="Tiap foto jadi satu barang. Varian dapat ditambah setelahnya lewat Ubah."
        className="sm:max-w-160"
        showClose={!saving}
      >
        <ul className="flex flex-col divide-y rounded-xl border px-3.5">
          {rows.map((row, i) => (
            <li
              key={row.key}
              className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-3 md:grid-cols-[3.5rem_minmax(0,1fr)_11rem_auto] md:items-center"
            >
              <ProductThumb src={row.preview} className="size-14 rounded-lg" />
              <Input
                aria-label={`Nama barang ${i + 1}`}
                placeholder="Nama barang"
                value={row.name}
                disabled={saving}
                aria-invalid={invalid && !row.name.trim()}
                onChange={(e) => update(row.key, { name: e.target.value })}
              />
              <MoneyInput
                aria-label={`Harga satuan ${row.name || `barang ${i + 1}`}`}
                placeholder="Harga satuan"
                value={row.price}
                disabled={saving}
                aria-invalid={invalid && !row.price}
                onValueChange={(price) => update(row.key, { price })}
                className="max-md:col-start-2 max-md:row-start-2"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Hapus foto ${row.name || i + 1}`}
                disabled={saving}
                onClick={() => remove(row)}
                className="max-md:col-start-3 max-md:row-start-1"
              >
                <XIcon />
              </Button>
              {row.error && (
                <p className="text-destructive text-label col-span-full md:col-start-2">
                  {row.error}
                </p>
              )}
            </li>
          ))}
        </ul>

        {rows.length < MAX_FILES && (
          <Button
            type="button"
            variant="dashed"
            size="sm"
            disabled={saving}
            onClick={() => input.current?.click()}
            className="justify-self-start"
          >
            <PlusIcon /> Tambah foto
          </Button>
        )}
        {skipped && <p className="text-warning text-label">{skipped}</p>}
        {invalid && <FieldError>Isi nama dan harga semua barang.</FieldError>}

        <div className="flex gap-2.5 max-md:flex-col-reverse">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={saving}
            onClick={close}
          >
            Batal
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={saving || !rows.length}
            onClick={saveAll}
            className="md:flex-1"
          >
            {saving
              ? `Menyimpan ${(progress ?? 0) + 1} dari ${rows.length}…`
              : `Simpan ${rows.length} barang`}
          </Button>
        </div>
      </ResponsiveSheet>
    </>
  );
}
