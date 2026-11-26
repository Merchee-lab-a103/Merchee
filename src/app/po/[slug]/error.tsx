"use client";

import { Button } from "@/components/ui/button";

export default function BuyerError({ reset }: { reset: () => void }) {
  return (
    <section className="mx-auto flex w-full max-w-115 flex-1 flex-col justify-center gap-3 text-center">
      <h1 className="text-h1-mobile">Pesanan gagal dimuat</h1>
      <p className="text-body-sm text-muted-foreground">
        Koneksi terputus atau server sedang sibuk. Coba muat ulang.
      </p>
      <Button size="lg" onClick={reset}>
        Coba lagi
      </Button>
    </section>
  );
}
