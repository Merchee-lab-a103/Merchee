"use client";

import { useState } from "react";
import Image from "next/image";
import { EyeIcon, ExternalLinkIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Tombol ikon mata yang membuka gambar dalam ukuran besar (induknya perlu `relative`).
 * Dengan `label`, pemicunya berupa teks link, mis. "Bukti". Berkas yang ternyata
 * bukan gambar (mis. bukti PDF di URL tanpa ekstensi) diganti tombol buka berkas.
 */
export function ImageViewer({
  src,
  alt,
  label,
  className,
}: {
  src: string;
  alt: string;
  label?: string;
  /** Kelas tambahan untuk pemicu teks (`label`), mis. `self-start`. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [notImage, setNotImage] = useState(false);
  return (
    <>
      {label ? (
        <Button
          type="button"
          variant="link"
          className={cn("text-body-sm font-bold", className)}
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
          <DialogTitle className={notImage ? "text-h5 pr-12" : "sr-only"}>
            {alt}
          </DialogTitle>
          {notImage ? (
            <>
              <p className="text-body-sm text-foreground-secondary">
                Berkas ini bukan gambar (mis. PDF), jadi tidak bisa ditampilkan
                di sini.
              </p>
              <Button
                variant="outline"
                nativeButton={false}
                render={<a href={src} target="_blank" rel="noreferrer" />}
              >
                <ExternalLinkIcon />
                Buka berkas
              </Button>
            </>
          ) : (
            <span className="relative block aspect-square w-full">
              <Image
                src={src}
                alt={alt}
                fill
                unoptimized
                onError={() => setNotImage(true)}
                className="object-contain"
              />
            </span>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
