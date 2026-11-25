import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Tombol utama yang menempel di bawah layar HP. Tidak tampil di desktop. */
export function BottomBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-card fixed inset-x-0 bottom-0 z-30 flex gap-2.5 border-t px-4 pt-3 pb-4 md:hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}
