import { Suspense, type ReactNode } from "react";

import { PageSkeleton, PoProvider } from "./po-context";

// Detail PO dimuat di browser, jadi navigasi ke halaman PO memang menunggu
// (tampil skeleton dulu). Keluarkan segmen ini dari validasi instant navigation.
export const instant = false;

export default function PoLayout({ children }: { children: ReactNode }) {
  // poId baru diketahui saat request, jadi useParams/usePathname di bawah sini
  // butuh Suspense supaya halaman tetap bisa di-prerender (cacheComponents).
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PoProvider>{children}</PoProvider>
    </Suspense>
  );
}
