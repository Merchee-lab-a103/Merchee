import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** Kartu form yang sedang dibuka, mis. edit barang atau paket. */
export function EditorCard({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "bg-card border-primary relative rounded-xl border-2 p-4 shadow-[0_12px_16px_rgb(47_92_232/0.12)] md:p-6.5",
        className,
      )}
      {...props}
    />
  );
}
