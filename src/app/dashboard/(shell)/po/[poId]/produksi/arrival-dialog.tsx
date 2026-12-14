"use client";

import { useMemo, useState } from "react";

import { DateField } from "@/components/date-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { recordArrivals } from "@/lib/api/endpoints";
import type { ArrivalInput, ArrivalRow, Production } from "@/lib/api/types";
import {
  allocationProblem,
  arrivalTabs,
  defaultAllocation,
  groupProducts,
  hasVariants,
  productStatus,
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
 * Hi-fi 33–34: pop-up "Catat barang datang", satu tab per vendor.
 * Di HP jadi layar penuh dengan Batal/Simpan menempel di bawah.
 * Dengan `vendorId`, hanya barang vendor itu (dibuka dari kartu vendornya).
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
  vendorId?: string;
  onClose: () => void;
  onSaved: (allArrived: boolean) => void;
}) {
  const vendor = production.vendorOrders.find((v) => v.id === vendorId);
  const rows = production.arrivalChecklist;
  const tabs = useMemo(
    () =>
      vendor
        ? [
            {
              id: vendor.id,
              label: vendor.vendorName,
              productIds: vendor.items.flatMap((i) => i.productId ?? []),
            },
          ]
        : arrivalTabs(production.vendorOrders, rows),
    [vendor, production.vendorOrders, rows],
  );
  const tabDone = (productIds: string[]) =>
    groupProducts(rows.filter((r) => productIds.includes(r.productId))).every(
      (p) => productStatus(p.rows).kind === "COMPLETE",
    );
  const [tabId, setTabId] = useState(
    () => (tabs.find((t) => !tabDone(t.productIds)) ?? tabs[0])?.id,
  );
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      rows.map((r) => [rowKey(r), r.receivedQty?.toString() ?? ""]),
    ),
  );
  const [allocations, setAllocations] = useState<Record<string, Allocation>>(
    {},
  );
  const [editAllocation, setEditAllocation] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const today = jakartaDay();
  const [arrivedOn, setArrivedOn] = useState(today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tab = tabs.find((t) => t.id === tabId) ?? tabs[0];
  const tabRows = rows.filter((r) => tab?.productIds.includes(r.productId));
  const products = groupProducts(tabRows);

  const count = (r: ArrivalRow) =>
    values[rowKey(r)] === "" ? null : Number(values[rowKey(r)]);
  const missingOf = (r: ArrivalRow) => {
    const n = count(r);
    return n === null ? 0 : Math.max(0, r.promisedQty - n);
  };
  const allocationOf = (r: ArrivalRow) =>
    allocations[rowKey(r)] ?? defaultAllocation(r, missingOf(r));
  const short = tabRows.filter((r) => missingOf(r) > 0);
  const problems = short.filter((r) =>
    allocationProblem(r, missingOf(r), allocationOf(r)),
  );
  const received = tabRows.reduce((sum, r) => sum + (count(r) ?? 0), 0);
  const promised = tabRows.reduce((sum, r) => sum + r.promisedQty, 0);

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
        tabRows.map((r) => [rowKey(r), String(r.promisedQty)]),
      ),
    }));
    setAllocations({});
  }

  async function save() {
    // Hanya baris yang diisi dan berubah, supaya tanggal datang barang lain tetap.
    const items: ArrivalInput[] = tabRows.flatMap((r) => {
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
    if (problems.length) {
      setEditAllocation(true);
      setError("Lengkapi pembagian kekurangan ke bidang dulu.");
      return;
    }
    if (arrivedOn > today) {
      setError("Tanggal datang tidak boleh setelah hari ini.");
      return;
    }
    if (!items.length) {
      if (tabRows.every((r) => count(r) !== null)) onClose();
      else setError("Isi jumlah barang yang sudah datang dulu.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const result = await recordArrivals(poId, items, arrivedOn);
      toast.add({ title: "Barang datang dicatat", type: "success" });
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
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none sm:max-w-none md:max-w-190">
        <div className="flex flex-col gap-4 px-4 pt-5 md:px-7 md:pt-7">
          <DialogTitle className="text-h5 md:text-h4 pr-12">
            Catat barang datang
            {vendor && (
              <span className="text-body text-foreground-secondary block font-semibold">
                {vendor.vendorName}
              </span>
            )}
          </DialogTitle>
          {tabs.length > 1 && (
            <div
              role="tablist"
              aria-label="Vendor"
              className="md:bg-muted -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:w-fit md:max-w-full md:gap-0 md:rounded-full md:p-1"
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={t.id === tab.id}
                  onClick={() => {
                    setTabId(t.id);
                    setError(null);
                  }}
                  className={cn(
                    "text-body-sm h-10 shrink-0 rounded-full border px-4 font-semibold whitespace-nowrap md:border-0",
                    t.id === tab.id
                      ? "bg-foreground text-primary-foreground border-foreground"
                      : "bg-card text-foreground-secondary md:bg-transparent",
                  )}
                >
                  {t.label}
                  {tabDone(t.productIds) && " ✓"}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-4 md:px-7">
          {products.map((product) =>
            hasVariants(product) ? (
              <VariantProduct
                key={product.productId}
                product={product}
                collapsed={
                  !expanded.has(product.productId) &&
                  product.rows.every((r) => count(r) === r.promisedQty)
                }
                onExpand={() =>
                  setExpanded((all) => new Set(all).add(product.productId))
                }
                count={count}
                qtyInput={qtyInput}
              />
            ) : (
              <div
                key={product.productId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
              >
                <div>
                  <p className="text-body font-bold">{product.name}</p>
                  <p className="text-caption text-foreground-secondary">
                    Tanpa varian
                  </p>
                </div>
                <span className="text-body-sm text-foreground-secondary flex items-center gap-2.5">
                  Diterima
                  {qtyInput(product.rows[0], `Jumlah ${product.name} diterima`)}
                </span>
              </div>
            ),
          )}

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
              invalid={arrivedOn > today}
              className="md:w-56"
            />
          </div>

          {short.length > 0 ? (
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
          ) : (
            tabRows.length > 0 &&
            tabRows.every((r) => count(r) !== null) && (
              <p className="bg-accent text-primary text-body-sm rounded-lg p-3.5 font-bold">
                ✓ Lengkap
              </p>
            )
          )}

          <Button
            variant="secondary"
            onClick={fillAll}
            className="text-primary md:hidden"
          >
            Semua lengkap
          </Button>
          {error && <FieldError>{error}</FieldError>}
        </div>

        <div className="bg-card flex gap-2.5 border-t px-4 pt-3 pb-4 md:justify-end md:border-0 md:px-7 md:pt-2 md:pb-7">
          <Button
            variant="outline"
            onClick={fillAll}
            className="hidden md:inline-flex"
          >
            Semua lengkap
          </Button>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            disabled={saving}
            onClick={save}
            className="flex-1 md:flex-none"
          >
            {saving
              ? "Menyimpan…"
              : `Simpan · ${received} dari ${promised} diterima`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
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
  return (
    <span className="flex items-center gap-2">
      <Input
        inputMode="numeric"
        aria-label={label}
        aria-invalid={missing > 0 || undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-16 px-2.5 text-right md:w-18"
      />
      <span className="text-caption text-foreground-secondary whitespace-nowrap">
        dari {row.promisedQty}
      </span>
      {missing > 0 && (
        <Badge variant="destructive" className="hidden md:inline-flex">
          Kurang {missing}
        </Badge>
      )}
    </span>
  );
}

function VariantProduct({
  product,
  collapsed,
  onExpand,
  count,
  qtyInput,
}: {
  product: ArrivalProduct;
  collapsed: boolean;
  onExpand: () => void;
  count: (r: ArrivalRow) => number | null;
  qtyInput: (r: ArrivalRow, label: string) => React.ReactNode;
}) {
  const grid = variantGrid(product);
  const received = product.rows.reduce((sum, r) => sum + (count(r) ?? 0), 0);
  const promised = product.rows.reduce((sum, r) => sum + r.promisedQty, 0);
  const label = (r: ArrivalRow) =>
    `${product.name} ${Object.values(r.options).join(" ")} diterima`;

  if (collapsed) {
    const byRow = grid
      ? grid.rows.map((value) => {
          const qty = product.rows
            .filter((r) => r.options[grid.rowType.typeName] === value)
            .reduce((sum, r) => sum + r.promisedQty, 0);
          return `${value} ${qty}`;
        })
      : [];
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
        <div className="min-w-0">
          <p className="text-body font-bold">{product.name}</p>
          {byRow.length > 0 && (
            <p className="text-caption text-foreground-secondary">
              {byRow.join(" · ")}
            </p>
          )}
        </div>
        <span className="flex items-center gap-2.5">
          <Badge variant="info">
            ✓ {received} dari {promised}
          </Badge>
          <Button variant="outline" size="sm" onClick={onExpand}>
            Rinci{grid ? ` per ${grid.rowType.typeName.toLowerCase()}` : ""}
          </Button>
        </span>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="bg-muted flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <p className="text-body font-bold">{product.name}</p>
        <p className="text-body-sm font-bold">
          <span className={cn(received < promised && "text-destructive")}>
            {received}
          </span>{" "}
          dari {promised} diterima
        </p>
      </div>
      {grid ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-caption text-foreground-secondary border-b text-left font-bold uppercase">
                <th className="px-4 py-2.5 font-bold">
                  {grid.rowType.typeName}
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
                <tr key={value} className="border-b last:border-0">
                  <td className="px-4 py-2">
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
