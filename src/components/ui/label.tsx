"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

function Label({
  className,
  required = false,
  children,
  ...props
}: React.ComponentProps<"label"> & {
  /** Tampilkan bintang merah untuk kolom wajib. */
  required?: boolean;
}) {
  return (
    <label
      data-slot="label"
      className={cn(
        "text-label text-foreground-secondary flex items-center gap-2 font-semibold select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
      {required && <RequiredMark className="-ml-1.5" />}
    </label>
  );
}

/** Bintang merah penanda kolom wajib. */
function RequiredMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("text-destructive ml-0.5", className)}>
      *
    </span>
  );
}

export { Label, RequiredMark };
