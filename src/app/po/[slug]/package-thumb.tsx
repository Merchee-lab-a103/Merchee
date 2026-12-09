import Image from "next/image";

import { isLegacyUpload } from "@/lib/files";
import { cn } from "@/lib/utils";

/** Maks. foto yang tampil; sisanya jadi "+N" di kotak terakhir. */
const MAX = 4;

/**
 * Foto paket. Paket tidak punya foto sendiri, jadi dipakai kolase foto barang di
 * dalamnya: 1 foto penuh, 2 berdampingan, 3 = satu besar + dua kecil, 4+ = 2×2.
 * Kalau suatu saat paket punya foto (`imageUrl`), foto itu yang dipakai.
 */
export function PackageThumb({
  imageUrl,
  productImages,
  className,
}: {
  imageUrl: string | null;
  productImages: (string | null)[];
  className?: string;
}) {
  const own = imageUrl && !isLegacyUpload(imageUrl) ? [imageUrl] : [];
  const fromProducts = [
    ...new Set(
      productImages.filter(
        (src): src is string => !!src && !isLegacyUpload(src),
      ),
    ),
  ];
  const all = own.length ? own : fromProducts;
  const shown = all.slice(0, MAX);
  const hidden = all.length - shown.length;

  return (
    <div
      className={cn(
        "bg-border grid gap-1 overflow-hidden rounded-lg",
        shown.length === 2 && "grid-cols-2",
        shown.length === 3 && "grid-cols-2 grid-rows-2",
        shown.length >= 4 && "grid-cols-2 grid-rows-2",
        className,
      )}
    >
      {shown.map((src, i) => (
        <span
          key={src}
          className={cn(
            "bg-border relative",
            shown.length === 3 && i === 0 && "row-span-2",
          )}
        >
          <Image src={src} alt="" fill unoptimized className="object-cover" />
          {hidden > 0 && i === shown.length - 1 && (
            <span className="bg-foreground/55 text-primary-foreground text-h5 absolute inset-0 flex items-center justify-center font-extrabold">
              +{hidden}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}
