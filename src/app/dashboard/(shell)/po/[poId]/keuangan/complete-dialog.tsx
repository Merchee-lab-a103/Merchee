"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { completePo } from "@/lib/api/endpoints";
import type { Finance } from "@/lib/api/types";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { usePo } from "../po-context";

/**
 * Konfirmasi "Selesaikan PO" (belum ada di hi-fi). Kalau masih ada vendor belum lunas,
 * diingatkan dulu. Sprint 1 tanpa ulasan vendor (hi-fi 40 menyusul di Sprint 2).
 */
export function CompletePoDialog({
  open,
  onOpenChange,
  vendors,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vendors: Finance["cashOutDetails"];
}) {
  const { po, reload } = usePo();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const unpaid = vendors.filter((v) => v.status !== "PAID");

  async function complete() {
    setSaving(true);
    try {
      await completePo(po.id);
      reload();
      router.push(`/dashboard/po/${po.id}/selesai`);
    } catch (e) {
      setSaving(false);
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(complete);
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      showClose={false}
      className="sm:max-w-108"
      title="Selesaikan PO?"
      description="Status PO jadi Selesai dan semua halaman PO ini hanya bisa dibaca."
    >
      {unpaid.length > 0 && (
        <div className="bg-warning-tint text-warning flex flex-col gap-1 rounded-lg p-3.5">
          <p className="text-body-sm font-extrabold">
            {unpaid.length} vendor belum lunas
          </p>
          <p className="text-label">
            {unpaid.map((v) => v.vendorName).join(", ")}. Bukti pelunasannya
            belum diunggah.
          </p>
        </div>
      )}
      <div className="flex gap-2.5 max-md:flex-col-reverse">
        <Button
          variant="outline"
          size="lg"
          disabled={saving}
          onClick={() => onOpenChange(false)}
          className="flex-1"
        >
          Batal
        </Button>
        <Button
          size="lg"
          disabled={saving}
          onClick={complete}
          className="flex-1"
        >
          {unpaid.length ? "Tetap selesaikan" : "Selesaikan PO"}
        </Button>
      </div>
    </ResponsiveSheet>
  );
}
