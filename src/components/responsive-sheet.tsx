"use client";

import type { ReactNode } from "react";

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
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";

/** Pop-up di desktop, bottom sheet di HP. */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  className,
  showClose = true,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Kelas tambahan untuk pop-up desktop, mis. lebar. */
  className?: string;
  /** Tombol × di pop-up desktop. */
  showClose?: boolean;
  children: ReactNode;
}) {
  const desktop = useIsDesktop();
  if (desktop)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={showClose}
          className={cn(
            "max-h-[90dvh] gap-3.5 overflow-x-hidden overflow-y-auto sm:max-w-115 [&>*]:min-w-0",
            className,
          )}
        >
          <div className="flex flex-col gap-1">
            <DialogTitle className="text-h5">{title}</DialogTitle>
            {description && (
              <DialogDescription>{description}</DialogDescription>
            )}
          </div>
          {children}
        </DialogContent>
      </Dialog>
    );
  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent>
        <div className="flex max-h-[85dvh] flex-col gap-3.5 overflow-y-auto px-4.5 pt-2 pb-6">
          <div className="flex flex-col gap-1">
            <DrawerTitle className="text-h5">{title}</DrawerTitle>
            {description && (
              <DrawerDescription>{description}</DrawerDescription>
            )}
          </div>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
