"use client";

import { useState, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { DateField } from "@/components/date-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/client";
import { recordArrivals } from "@/lib/api/endpoints";
import type { ArrivalInput, ArrivalRow, Production } from "@/lib/api/types";
import {
  allocationProblem,
  defaultAllocation,
  groupProducts,
  hasVariants,
  rowKey,
  shortageText,
  variantGrid,
  type Allocation,
  type ArrivalProduct,
} from "@/lib/arrival-form";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";
import { jakartaDay } from "@/modules/vendor/model";

/**
 * Pop-up "Catat barang datang" untuk satu vendor, dibuka dari kartunya. Di HP
 * jadi layar penuh dengan Batal/Simpan menempel di bawah.
 */
export function ArrivalDialog({
  poId,
  production,
  vendorId,
  onClose,
  onSaved,
}: {
  poId: string;
  production: Production;
  vendorId: string;
  onClose: () => void;
  onSaved: (allArrived: boolean) => void;
}) {
  const vendor = production.vendorOrders.find((v) => v.id === vendorId);
  const rows = production.arrivalChecklist.filter((r) =>
    vendor?.items.some((i) => i.productId === r.productId),
  );
  const products = groupProducts(rows);
  const saved = (r: ArrivalRow) => r.receivedQty?.toString() ?? "";
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [rowKey(r), saved(r)])),
  );
  const [allocations, setAllocations] = useState<Record<string, Allocation>>(
    {},
  );
  const [editAllocation, setEditAllocation] = useState(false);
  const today = jakartaDay();
  const [arrivedOn, setArrivedOn] = useState(today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);

  const count = (r: ArrivalRow) =>
    values[rowKey(r)] === "" ? null : Number(values[rowKey(r)]);
  const over = (r: ArrivalRow) => (count(r) ?? 0) > r.promisedQty;
  const missingOf = (r: ArrivalRow) => {
    const n = count(r);
    return n === null ? 0 : Math.max(0, r.promisedQty - n);
  };
  const allocationOf = (r: ArrivalRow) =>
    allocations[rowKey(r)] ?? defaultAllocation(r, missingOf(r));
  const short = rows.filter((r) => missingOf(r) > 0);
  const problems = short.filter((r) =>
    allocationProblem(r, missingOf(r), allocationOf(r)),
  );
  const received = rows.reduce((sum, r) => sum + (count(r) ?? 0), 0);
  const promised = rows.reduce((sum, r) => sum + r.promisedQty, 0);
  const filled = rows.some((r) => count(r) !== null);
  const tooMany = rows.some(over);
  const badDate = arrivedOn > today;
  const dirty =
    rows.some((r) => values[rowKey(r)] !== saved(r)) ||
    Object.keys(allocations).length > 0 ||
    arrivedOn !== today;
  // Alasan Simpan nonaktif, tampil di samping tombol.
  const blocked = tooMany
    ? "Ada jumlah yang melebihi pesanan"
    : !filled
      ? "Isi jumlah yang sudah datang dulu"
      : badDate
        ? "Perbaiki tanggal datang dulu"
        : null;

  function close() {
    if (saving) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  }

  function setCount(r: ArrivalRow, value: string) {
    setValues((all) => ({ ...all, [rowKey(r)]: value.replace(/\D/g, "") }));
    // Jumlah berubah: pembagian ke bidang dihitung ulang dari bawaan.
    setAllocations((all) => {
      const rest = { ...all };
      delete rest[rowKey(r)];
      return rest;
    });
  }

  function fillAll() {
    setValues((all) => ({
      ...all,
      ...Object.fromEntries(
        rows.map((r) => [rowKey(r), String(r.promisedQty)]),
      ),
    }));
    setAllocations({});
  }

  async function save() {
    if (blocked || saving) return;
    if (problems.length) {
      setEditAllocation(true);
      setError("Lengkapi pembagian kekurangan ke bidang dulu.");
      return;
    }
    // Kosong = belum datang. Hanya baris yang diisi dan berubah yang dikirim,
    // supaya tanggal datang barang lain tetap.
    const items: ArrivalInput[] = rows.flatMap((r) => {
      const n = count(r);
      if (n === null) return [];
      if (n === r.receivedQty && !allocations[rowKey(r)]) return [];
      const missing = missingOf(r);
      return [
        {
          productId: r.productId,
          variantKey: r.variantKey,
          receivedQty: n,
          shortages: missing
            ? Object.entries(allocationOf(r))
                .filter(([, qty]) => qty > 0)
                .map(([subsectionId, missingQty]) => ({
                  subsectionId,
                  missingQty,
                  note: r.shortages.find((s) => s.subsectionId === subsectionId)
                    ?.note,
                }))
            : [],
        },
      ];
    });
    if (!items.length) return onClose();
    setError(null);
    setSaving(true);
    try {
      const result = await recordArrivals(poId, items, arrivedOn);
      onSaved(result.allArrived);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.status < 500) setError(e.message);
      else toastSaveFailed(save);
    } finally {
      setSaving(false);
    }
  }

  const qtyInput = (r: ArrivalRow, label: string) => (
    <QtyInput
      row={r}
      label={label}
      value={values[rowKey(r)]}
      missing={missingOf(r)}
      onChange={(v) => setCount(r, v)}
    />
  );

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none sm:max-w-none md:max-w-190">
        <div className="flex flex-col items-start gap-3 px-4 pt-5 md:gap-4 md:px-7 md:pt-7">
          <DialogTitle className="text-h5 md:text-h4 pr-12">
            Catat barang datang
            {vendor && (
              <span className="max-md:text-caption max-md:text-foreground-secondary max-md:block max-md:font-semibold">
                <span className="max-md:hidden"> · </span>
                {vendor.vendorName}
              </span>
            )}
          </DialogTitle>
          <Button variant="outline" size="sm" onClick={fillAll}>
            Isi semua sesuai pesanan
          </Button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-4 md:px-7">
          {products.map((product) => (
            <ProductTable
              key={product.productId}
              product={product}
              status={productLabel(product)}
              qtyInput={qtyInput}
            />
          ))}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="arrived-on"
              className="text-label text-foreground-secondary font-semibold"
            >
              Tanggal datang
            </label>
            <DateField
              id="arrived-on"
              title="Tanggal datang"
              value={arrivedOn}
              onChange={setArrivedOn}
              invalid={badDate}
              className="md:w-64"
            />
            {badDate && (
              <FieldError>
                Tanggal datang tidak boleh setelah hari ini.
              </FieldError>
            )}
          </div>

          {short.length > 0 && (
            <div className="bg-destructive-tint flex flex-col gap-2 rounded-lg p-3.5">
              <p className="text-destructive text-body-sm font-bold">
                {short.map((r) => shortageText(r, missingOf(r))).join(" · ")}
              </p>
              <AllocationSummary
                rows={short}
                missingOf={missingOf}
                allocationOf={allocationOf}
                editing={editAllocation || problems.length > 0}
                onEdit={() => setEditAllocation(true)}
                onChange={(r, allocation) =>
                  setAllocations((all) => ({ ...all, [rowKey(r)]: allocation }))
                }
              />
            </div>
          )}
        </div>

        <div className="bg-card flex flex-col gap-2.5 border-t px-4 pt-3 pb-4 md:flex-row md:items-center md:border-0 md:px-7 md:pt-2 md:pb-7">
          <div className="min-w-0 md:flex-1">
            {error ? (
              <FieldError>{error}</FieldError>
            ) : (
              blocked && (
                <p className="text-caption text-foreground-secondary">
                  {blocked}
                </p>
              )
            )}
          </div>
          <div className="flex gap-2.5">
            <Button variant="outline" disabled={saving} onClick={close}>
              Batal
            </Button>
            <Button
              disabled={saving || Boolean(blocked)}
              onClick={save}
              className="flex-1 md:flex-none"
            >
              {saving ? (
                "Menyimpan…"
              ) : tooMany || !filled ? (
                "Simpan"
              ) : (
                <>
                  Simpan · {received} dari {promised}
                  <span className="max-md:hidden"> diterima</span>
                </>
              )}
            </Button>
          </div>
        </div>

        <ConfirmDialog
          open={confirmClose}
          onOpenChange={setConfirmClose}
          title="Buang isian yang belum disimpan?"
          cancelLabel="Lanjut isi"
          confirmLabel="Buang"
          onConfirm={onClose}
        />
      </DialogContent>
    </Dialog>
  );

  /** Status di kepala tabel barang. */
  function productLabel(product: ArrivalProduct) {
    if (product.rows.some(over))
      return { text: "Ada jumlah yang salah", danger: true };
    const got = product.rows.reduce((sum, r) => sum + (count(r) ?? 0), 0);
    const want = product.rows.reduce((sum, r) => sum + r.promisedQty, 0);
    // Barang lain sudah diisi, barang ini belum sama sekali.
    if (filled && product.rows.every((r) => count(r) === null))
      return { text: "Belum datang", danger: false };
    return {
      text: `${got} dari ${want} diterima`,
      danger: product.rows.some((r) => missingOf(r) > 0),
    };
  }
}

function QtyInput({
  row,
  label,
  value,
  missing,
  onChange,
}: {
  row: ArrivalRow;
  label: string;
  value: string;
  missing: number;
  onChange: (value: string) => void;
}) {
  const tooMany = Number(value || 0) > row.promisedQty;
  return (
    // Grid, bukan flex-wrap: pesan di bawah isian tidak ikut melebarkan baris
    // isian, jadi isiannya tidak bergeser saat pesan muncul.
    <span className="grid justify-items-start gap-1">
      <span className="flex items-center gap-2">
        <Input
          inputMode="numeric"
          aria-label={label}
          aria-invalid={tooMany || missing > 0 || undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-16 px-2.5 md:w-18"
        />
        <span className="text-caption text-foreground-secondary whitespace-nowrap">
          dari {row.promisedQty}
        </span>
        {!tooMany && missing > 0 && (
          <Badge variant="destructive" className="max-md:hidden">
            Kurang {missing}
          </Badge>
        )}
      </span>
      {tooMany ? (
        <span className="text-caption text-destructive font-bold">
          Maksimal {row.promisedQty}
        </span>
      ) : (
        missing > 0 && (
          <Badge variant="destructive" className="md:hidden">
            Kurang {missing}
          </Badge>
        )
      )}
    </span>
  );
}

/** Tabel ukuran satu barang, selalu terbuka. */
function ProductTable({
  product,
  status,
  qtyInput,
}: {
  product: ArrivalProduct;
  status: { text: string; danger: boolean };
  qtyInput: (r: ArrivalRow, label: string) => ReactNode;
}) {
  const grid = hasVariants(product) ? variantGrid(product) : null;
  const label = (r: ArrivalRow) =>
    `${product.name} ${Object.values(r.options).join(" ")} diterima`.replace(
      /\s+/g,
      " ",
    );
  return (
    // shrink-0: di area yang menggulir, tabel tidak boleh ikut menyusut dan terpotong.
    <div className="shrink-0 overflow-hidden rounded-xl border">
      <div className="bg-accent flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <p className="text-body font-bold">{product.name}</p>
        <p
          className={cn(
            "text-body-sm font-bold",
            status.danger && "text-destructive",
          )}
        >
          {status.text}
        </p>
      </div>
      {grid ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-caption text-foreground-secondary border-b text-left font-bold uppercase">
                <th className="px-4 py-2.5 font-bold">
                  <span className="max-md:sr-only">
                    {grid.rowType.typeName}
                  </span>
                </th>
                {(grid.colType?.options ?? ["Diterima"]).map((col) => (
                  <th key={col} className="px-2 py-2.5 font-bold">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.rows.map((value) => (
                <tr key={value} className="border-b align-top last:border-0">
                  <td className="px-4 py-2 pt-4.5">
                    <Badge variant="tag">{value}</Badge>
                  </td>
                  {grid.colType ? (
                    grid.colType.options.map((col) => {
                      const r = grid.cell(value, col);
                      return (
                        <td key={col} className="px-2 py-2">
                          {r ? qtyInput(r, label(r)) : null}
                        </td>
                      );
                    })
                  ) : (
                    <td className="px-2 py-2">
                      {qtyInput(grid.cell(value)!, label(grid.cell(value)!))}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : !hasVariants(product) ? (
        // Tanpa varian: satu isian di bawah judul kolom, seperti tabel ukuran.
        <>
          <p className="text-caption text-foreground-secondary border-b px-4 py-2.5 font-bold uppercase">
            Diterima
          </p>
          <div className="px-4 py-2">
            {qtyInput(product.rows[0], label(product.rows[0]))}
          </div>
        </>
      ) : (
        <ul className="divide-y">
          {product.rows.map((r) => (
            <li
              key={r.variantKey}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
            >
              <span className="text-body-sm font-semibold">
                {Object.values(r.options).join(" / ")}
              </span>
              {qtyInput(r, label(r))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Kekurangan dibagi ke bidang (dipakai halaman Pembagian). */
function AllocationSummary({
  rows,
  missingOf,
  allocationOf,
  editing,
  onEdit,
  onChange,
}: {
  rows: ArrivalRow[];
  missingOf: (r: ArrivalRow) => number;
  allocationOf: (r: ArrivalRow) => Allocation;
  editing: boolean;
  onEdit: () => void;
  onChange: (r: ArrivalRow, allocation: Allocation) => void;
}) {
  const withSections = rows.filter((r) => r.subsections.length > 0);
  if (!withSections.length) return null;
  if (!editing)
    return (
      <p className="text-label text-destructive">
        Untuk bidang:{" "}
        {withSections
          .map((r) =>
            r.subsections
              .filter((s) => allocationOf(r)[s.id])
              .map((s) => `${s.name} ${allocationOf(r)[s.id]}`)
              .join(", "),
          )
          .filter(Boolean)
          .join(" · ") || "-"}{" "}
        <button
          type="button"
          onClick={onEdit}
          className="font-bold underline underline-offset-2"
        >
          Ubah
        </button>
      </p>
    );
  return (
    <div className="flex flex-col gap-3">
      {withSections.map((r) => {
        const allocation = allocationOf(r);
        const problem = allocationProblem(r, missingOf(r), allocation);
        return (
          <fieldset key={rowKey(r)} className="flex flex-col gap-1.5">
            <legend className="text-label text-destructive mb-1 font-bold">
              {shortageText(r, missingOf(r))}, bidang mana yang kurang?
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {r.subsections.map((s) => (
                <label
                  key={s.id}
                  className="text-body-sm flex items-center gap-2"
                >
                  {s.name}
                  <Input
                    inputMode="numeric"
                    value={allocation[s.id] ? String(allocation[s.id]) : ""}
                    onChange={(e) =>
                      onChange(r, {
                        ...allocation,
                        [s.id]: Number(e.target.value.replace(/\D/g, "")),
                      })
                    }
                    className="bg-card h-10 w-14 px-2 text-right"
                  />
                </label>
              ))}
            </div>
            {problem && <FieldError>{problem}</FieldError>}
          </fieldset>
        );
      })}
    </div>
  );
}
