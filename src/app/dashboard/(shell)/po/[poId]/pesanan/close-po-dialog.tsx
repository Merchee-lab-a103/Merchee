"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
import { ApiError } from "@/lib/api/client";
import { closePo } from "@/lib/api/endpoints";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { useIsDesktop } from "@/lib/use-is-desktop";

import { usePo } from "../po-context";

const TITLE = "Tutup PO sekarang?";
const DESCRIPTION = "Link PO tidak menerima pesanan baru lagi.";

export function ClosePoDialog({
  open,
  onOpenChange,
  unpaid,
  pending,
  onReview,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Orang yang belum bayar. */
  unpaid: number;
  /** Bukti yang belum dicek. */
  pending: number;
  /** "Cek {m} bukti dulu" */
  onReview: () => void;
}) {
  const { po, reload } = usePo();
  const router = useRouter();
  const desktop = useIsDesktop();
  const [saving, setSaving] = useState(false);

  async function close() {
    setSaving(true);
    try {
      await closePo(po.id);
      reload();
      // Halaman Rekap & kirim belum ada
      router.replace(`/dashboard/po/${po.id}/rekap`);
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && e.status === 401) return;
      // Sudah tidak Dibuka (mis. ditutup dari tab lain): muat ulang status PO.
      if (e instanceof ApiError && e.code === "INVALID_STATUS") reload();
      else toastSaveFailed(close);
    }
  }

  const stats = (unpaid > 0 || pending > 0) && (
    <div className="grid grid-cols-2 gap-2.5">
      <Stat value={unpaid} label="orang belum bayar" />
      <Stat value={pending} label="bukti belum dicek" />
    </div>
  );
  const confirm = (
    <Button size="lg" disabled={saving} onClick={close} className="w-full">
      Tutup PO &amp; lanjut ke rekap
    </Button>
  );
  const review = pending > 0 && (
    <Button
      variant="outline"
      size="lg"
      disabled={saving}
      onClick={() => {
        onOpenChange(false);
        onReview();
      }}
      className="flex-1"
    >
      Cek {pending} bukti dulu
    </Button>
  );

  if (desktop)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent showCloseButton={false} className="gap-4 sm:max-w-108">
          <div className="flex flex-col gap-2">
            <DialogTitle className="text-h3">{TITLE}</DialogTitle>
            <DialogDescription>{DESCRIPTION}</DialogDescription>
          </div>
          {stats}
          {confirm}
          <div className="flex gap-2.5">
            <Button
              variant="outline"
              size="lg"
              disabled={saving}
              onClick={() => onOpenChange(false)}
              className="flex-1"
            >
              Batal
            </Button>
            {review}
          </div>
        </DialogContent>
      </Dialog>
    );

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent>
        <div className="flex flex-col gap-4 px-4.5 pt-2 pb-6">
          <div className="flex flex-col gap-2">
            <DrawerTitle className="text-h3">{TITLE}</DrawerTitle>
            <DrawerDescription>{DESCRIPTION}</DrawerDescription>
          </div>
          {stats}
          {confirm}
          {review}
          <Button
            variant="link"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="self-center"
          >
            Batal
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="bg-warning-tint text-warning flex flex-col gap-0.5 rounded-lg p-3.5">
      <span className="text-[26px] leading-none font-extrabold">{value}</span>
      <span className="text-label font-bold">{label}</span>
    </div>
  );
}
