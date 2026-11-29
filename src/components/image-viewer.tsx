"use client";

import { useState } from "react";
import Image from "next/image";
import { EyeIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/**
 * Tombol ikon mata yang membuka gambar dalam ukuran besar (induknya perlu `relative`).
 * Dengan `label`, pemicunya berupa teks link, mis. "Bukti".
 */
export function ImageViewer({
  src,
  alt,
  label,
}: {
  src: string;
  alt: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {label ? (
        <Button
          type="button"
          variant="link"
          className="text-body-sm font-bold"
          onClick={() => setOpen(true)}
        >
          {label}
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Perbesar ${alt}`}
          title="Perbesar"
          onClick={() => setOpen(true)}
          className="bg-card/90 text-foreground-secondary hover:bg-card absolute top-1.5 right-1.5 shadow-sm"
        >
          <EyeIcon />
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-140">
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <span className="relative block aspect-square w-full">
            <Image
              src={src}
              alt={alt}
              fill
              unoptimized
              className="object-contain"
            />
          </span>
        </DialogContent>
      </Dialog>
    </>
  );
}
