import type { ReactNode } from "react";

import { fileSize } from "@/lib/format";

/** Baris file yang sudah diunggah: jenis, nama, ukuran, dan tombol aksi. */
export function FileRow({
  name,
  size,
  actions,
}: {
  name: string;
  size: number | null;
  actions?: ReactNode;
}) {
  return (
    <div className="bg-muted flex items-center gap-3 rounded-[14px] border p-3.25">
      <span className="bg-card border-input text-accent-foreground text-tiny flex h-12 w-10 shrink-0 items-center justify-center rounded-sm border font-extrabold uppercase">
        {name.split(".").pop()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body truncate font-bold">{name}</p>
        {size && (
          <p className="text-label text-muted-foreground">{fileSize(size)}</p>
        )}
      </div>
      {actions}
    </div>
  );
}
