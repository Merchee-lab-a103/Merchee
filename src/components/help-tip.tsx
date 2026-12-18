"use client";

import type { ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";

import { cn } from "@/lib/utils";

/**
 * Tanda "?" kecil yang menampilkan teks bantuan: muncul saat di-hover di
 * desktop, dan saat diketuk di HP.
 */
export function HelpTip({
  label,
  children,
  className,
}: {
  /** Nama untuk pembaca layar, mis. "Bantuan contoh barang". */
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={100}
        aria-label={label}
        className={cn(
          "bg-muted-foreground/35 hover:bg-primary focus-visible:ring-ring data-[popup-open]:bg-primary inline-flex size-4.5 shrink-0 items-center justify-center rounded-full text-[11px] leading-none font-extrabold tracking-normal text-white normal-case outline-none focus-visible:ring-4",
          className,
        )}
      >
        ?
      </Popover.Trigger>
      <TipPopup>{children}</TipPopup>
    </Popover.Root>
  );
}

/**
 * Membungkus tombol nonaktif: alasannya muncul saat di-hover di desktop, dan
 * saat diketuk di HP. Tombol nonaktif sendiri tidak menangkap pointer.
 */
export function ReasonTip({
  reason,
  children,
  className,
}: {
  reason: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={100}
        nativeButton={false}
        render={<span tabIndex={0} />}
        className={cn(
          "focus-visible:ring-ring inline-flex w-fit cursor-not-allowed rounded-full outline-none focus-visible:ring-4",
          className,
        )}
      >
        {children}
      </Popover.Trigger>
      <TipPopup>{reason}</TipPopup>
    </Popover.Root>
  );
}

function TipPopup({ children }: { children: ReactNode }) {
  return (
    <Popover.Portal>
      <Popover.Positioner sideOffset={8} className="z-50">
        <Popover.Popup className="bg-foreground text-primary-foreground text-body-sm shadow-card-raised max-w-64 rounded-lg px-3.5 py-2.5 outline-none">
          {children}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}
