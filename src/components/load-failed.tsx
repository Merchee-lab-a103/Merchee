import Link from "next/link";

import NotFound from "@/app/not-found";
import { NoAccess } from "@/components/no-access";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";

/**
 * Tampilan saat data gagal dimuat. 403 dan 404 tampil layar penuh,
 * 401 tidak menampilkan apa-apa karena sedang diarahkan ke login.
 */
export function LoadError({
  error,
  title,
  onRetry,
}: {
  error: unknown;
  title: string;
  onRetry: () => void;
}) {
  if (error instanceof ApiError && error.status === 401) return null;
  if (
    error instanceof ApiError &&
    (error.status === 403 || error.status === 404)
  )
    return (
      <div className="bg-background fixed inset-0 z-50 overflow-y-auto">
        {error.status === 403 ? <NoAccess /> : <NotFound />}
      </div>
    );
  return <LoadFailed title={title} onRetry={onRetry} />;
}

/** Pesan gagal memuat + tombol Coba lagi. Judulnya diisi per layar. */
export function LoadFailed({
  title,
  onRetry,
}: {
  title: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-3.5 p-1 md:flex-none md:gap-4.5 md:self-start">
      <div className="md:bg-card md:shadow-card-raised flex flex-col gap-3.5 md:w-160 md:gap-4.5 md:rounded-2xl md:border md:p-9">
        <span className="bg-destructive-tint text-destructive flex size-16 items-center justify-center rounded-[22px] text-[30px] font-extrabold md:size-13 md:rounded-full md:text-[26px]">
          !
        </span>
        <div className="flex flex-col gap-3.5 md:gap-1.5">
          <h2 className="text-h3 md:tracking-[-0.02em]">{title}</h2>
          <p className="text-body-lg text-foreground-secondary md:text-body">
            Koneksi terputus atau server sedang sibuk. Data kamu aman
            <span className="hidden md:inline">, coba muat ulang</span>.
          </p>
        </div>
        <div className="flex flex-col gap-2.5 md:flex-row">
          <Button size="lg" className="md:h-12.5 md:px-6.5" onClick={onRetry}>
            Coba lagi
          </Button>
          <Button
            variant="link"
            nativeButton={false}
            render={<Link href="/dashboard" />}
            className="h-11! no-underline md:hidden"
          >
            Kembali ke PO saya
          </Button>
          <Button
            variant="outline"
            size="lg"
            nativeButton={false}
            render={<Link href="/dashboard" />}
            className="hidden md:inline-flex md:h-12.5 md:px-5.5"
          >
            Kembali ke PO saya
          </Button>
        </div>
      </div>
    </div>
  );
}
