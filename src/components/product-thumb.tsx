import type { ReactNode } from "react";
import Image from "next/image";
import { isLegacyUpload } from "@/lib/files";

import { cn } from "@/lib/utils";

/** Foto barang, atau kotak abu-abu kalau belum ada foto. */
export function ProductThumb({
  src,
  placeholder,
  className,
}: {
  src: string | null;
  placeholder?: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-border relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md",
        className,
      )}
    >
      {src && !isLegacyUpload(src) ? (
        <Image src={src} alt="" fill unoptimized className="object-cover" />
      ) : (
        placeholder
      )}
    </span>
  );
}
