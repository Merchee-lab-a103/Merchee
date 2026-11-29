"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { completePo } from "@/lib/api/endpoints";
import type { Finance } from "@/lib/api/types";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { usePo } from "../po-context";

/** Daftar pembayaran yang belum beres, dalam kalimat untuk PIC. */
function outstandingLines({
  buyers,
  vendors,
  missingVendors,
}: Finance["outstandingPayments"]) {
  return [
    buyers.unpaid > 0 && `${buyers.unpaid} pembeli belum bayar`,
    buyers.pendingVerification > 0 &&
      `${buyers.pendingVerification} bukti bayar belum dicek`,
    buyers.rejected > 0 && `${buyers.rejected} bukti bayar ditolak`,
    vendors.length > 0 &&
      `${vendors.length} vendor belum lunas: ${vendors.map((v) => v.vendorName).join(", ")}`,
    missingVendors.length > 0 &&
      `${missingVendors.length} vendor belum dikirim dari Rekap: ${missingVendors.join(", ")}`,
  ].filter((line): line is string => Boolean(line));
}

/**
 * Konfirmasi "Selesaikan PO" (belum ada di hi-fi). Aturannya mengikuti BE: barang tanpa
 * modal memblokir; pembayaran yang belum beres boleh, tapi dikonfirmasi dulu.
 * Sprint 1 tanpa ulasan vendor (hi-fi 40 menyusul di Sprint 2).
 */
export function CompletePoDialog({
  open,
  onOpenChange,
  finance,
  onStale,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finance: Finance;
  /** Data keuangan di layar sudah tidak sama dengan server; muat ulang. */
  onStale: () => void;
}) {
  const { po, reload } = usePo();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const blocked = finance.missingCosts.length > 0;
  const outstanding = outstandingLines(finance.outstandingPayments);

  async function complete() {
    setSaving(true);
    try {
      await completePo(po.id, outstanding.length > 0);
      reload();
      router.push(`/dashboard/po/${po.id}/selesai`);
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && e.status === 401) return;
      if (
        e instanceof ApiError &&
        (e.code === "PO_COSTS_MISSING" ||
          e.code === "COMPLETION_CONFIRMATION_REQUIRED")
      ) {
        toast.add({
          title: "Data keuangan berubah",
          description: "Cek lagi sebelum menyelesaikan PO.",
          type: "error",
        });
        onStale();
      } else toastSaveFailed(complete);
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
      {blocked ? (
        <div className="bg-destructive-tint text-destructive flex flex-col gap-1 rounded-lg p-3.5">
          <p className="text-body-sm font-extrabold">
            Modal per pcs belum diisi
          </p>
          <p className="text-label">
            {finance.missingCosts.map((p) => p.name).join(", ")}. Isi dulu di
            halaman Keuangan sebelum menyelesaikan PO.
          </p>
        </div>
      ) : (
        outstanding.length > 0 && (
          <div className="bg-warning-tint text-warning flex flex-col gap-1.5 rounded-lg p-3.5">
            <p className="text-body-sm font-extrabold">
              Masih ada pembayaran yang belum beres
            </p>
            <ul className="text-label list-disc pl-4">
              {outstanding.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )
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
          disabled={saving || blocked}
          onClick={complete}
          className="flex-1"
        >
          {outstanding.length && !blocked
            ? "Tetap selesaikan"
            : "Selesaikan PO"}
        </Button>
      </div>
    </ResponsiveSheet>
  );
}
