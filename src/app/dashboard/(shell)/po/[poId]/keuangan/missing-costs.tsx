"use client";

import { useState } from "react";

import { MoneyInput } from "@/components/money-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { updateProductVendor } from "@/lib/api/endpoints";
import type { Finance } from "@/lib/api/types";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { usePo } from "../po-context";

type Missing = Finance["missingCosts"][number];

/**
 * Barang tanpa modal per pcs: bayar vendor & sisa kas belum bisa dihitung dan PO belum
 * bisa diselesaikan. Setelah PO ditutup, BE hanya mengizinkan mengisi modal yang masih
 * kosong; nama & jenis vendor yang sudah tercatat tetap dipakai.
 */
export function MissingCosts({
  products,
  onSaved,
}: {
  products: Missing[];
  onSaved: () => void;
}) {
  const { po } = usePo();
  const editable = po.status === "CLOSED";

  return (
    <section className="bg-warning-tint flex flex-col gap-3 rounded-2xl p-4 md:p-5">
      <div className="text-warning">
        <h2 className="text-body font-extrabold">
          Modal per pcs belum diisi untuk {products.length} barang
        </h2>
        <p className="text-label">
          {editable
            ? "Isi dulu supaya bayar vendor dan sisa kas bisa dihitung, dan PO bisa diselesaikan."
            : products.map((p) => p.name).join(", ")}
        </p>
      </div>
      {editable && (
        <ul className="flex flex-col gap-2.5">
          {products.map((p) => (
            <CostForm key={p.productId} product={p} onSaved={onSaved} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CostForm({
  product,
  onSaved,
}: {
  product: Missing;
  onSaved: () => void;
}) {
  const { po } = usePo();
  const [vendorName, setVendorName] = useState("");
  const [vendorSource, setVendorSource] = useState("");
  const [cost, setCost] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const ready = vendorName.trim() && vendorSource.trim() && cost;
  const id = `cost-${product.productId}`;

  async function save() {
    if (!ready || !cost || saving) return;
    setSaving(true);
    try {
      await updateProductVendor(po.id, product.productId, {
        vendorName: vendorName.trim(),
        vendorSource: vendorSource.trim(),
        costPerPiece: cost,
        // Sudah sampai tahap keuangan, jadi barangnya sudah diterima.
        sampleStatus: "ACCEPTED",
      });
      onSaved();
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && e.status === 401) return;
      // Sudah diisi dari tab lain atau PO berubah status: muat ulang saja.
      if (e instanceof ApiError && e.status === 409) onSaved();
      else toastSaveFailed(save);
    }
  }

  return (
    <li>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="bg-card flex flex-col gap-3 rounded-xl border p-3.5 md:grid md:grid-cols-[1fr_1fr_10rem_auto] md:items-end"
      >
        <p className="text-body font-extrabold md:col-span-4">{product.name}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-vendor`} required>
            Nama vendor
          </Label>
          <Input
            id={`${id}-vendor`}
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-source`} required>
            Jenis vendor
          </Label>
          <Input
            id={`${id}-source`}
            value={vendorSource}
            placeholder="Contoh: Percetakan"
            onChange={(e) => setVendorSource(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-cost`} required>
            Modal per pcs
          </Label>
          <MoneyInput id={`${id}-cost`} value={cost} onValueChange={setCost} />
        </div>
        <Button type="submit" disabled={!ready || saving}>
          {saving ? "Menyimpan…" : "Simpan"}
        </Button>
        <p className="text-caption text-foreground-secondary md:col-span-4">
          Kalau vendor barang ini sudah tercatat, nama dan jenis vendor yang
          lama tetap dipakai.
        </p>
      </form>
    </li>
  );
}
