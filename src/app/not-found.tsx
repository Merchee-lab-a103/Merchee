import Link from "next/link";

import { PublicShell } from "@/components/public-shell";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <PublicShell>
      <main className="mx-auto flex w-full max-w-280 flex-1 flex-col justify-center gap-3.5 pb-16 sm:gap-5">
        <p className="text-h5 text-primary text-8xl">404</p>
        <h1 className="text-[30px] leading-[1.1] font-extrabold tracking-[-0.03em] sm:text-[44px] sm:leading-[1.08]">
          Halaman ini tidak ada
        </h1>
        <p className="text-body-sm md:text-body-lg text-foreground-secondary max-w-130 sm:text-[18px] sm:leading-[1.55]">
          Link-nya mungkin salah ketik atau PO-nya sudah dihapus panitia. Cek
          lagi link dari grup.
        </p>
        <div className="flex flex-col items-center gap-2.5 md:flex-row">
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href="/pilih-peran" />}
            className="max-md:w-full"
          >
            Ke halaman utama
          </Button>

          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/pesanan" />}
            className="max-md:size-lg md:size-md max-md:w-full"
          >
            Lihat pesanan saya
          </Button>
        </div>
      </main>
    </PublicShell>
  );
}
