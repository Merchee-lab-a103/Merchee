"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useIsDesktop } from "@/lib/use-is-desktop";

/**
 * Konfirmasi aksi: pop-up di desktop, bottom sheet di mobile.
 * Tombolnya merah (aksi berbahaya) kecuali `tone="default"`.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Batal",
  pending = false,
  tone = "destructive",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  pending?: boolean;
  tone?: "destructive" | "default";
  onConfirm: () => void;
}) {
  const desktop = useIsDesktop();
  const cancel = (
    <Button
      variant="outline"
      size="lg"
      disabled={pending}
      onClick={() => onOpenChange(false)}
    >
      {cancelLabel}
    </Button>
  );
  const confirm = (
    <Button variant={tone} size="lg" disabled={pending} onClick={onConfirm}>
      {confirmLabel}
    </Button>
  );

  if (desktop)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent showCloseButton={false} className="sm:max-w-120">
          <DialogHeader className="pr-0">
            <DialogTitle>{title}</DialogTitle>
            {description && (
              <DialogDescription>{description}</DialogDescription>
            )}
          </DialogHeader>
          <DialogFooter>
            {cancel}
            {confirm}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
        </DrawerHeader>
        <DrawerFooter className="gap-2.5">
          {confirm}
          {cancel}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
