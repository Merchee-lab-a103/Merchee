import { Suspense, type ReactNode } from "react";

import { PageSkeleton, PoProvider } from "./po-context";

export default function PoLayout({ children }: { children: ReactNode }) {
  // poId baru diketahui saat request, jadi useParams/usePathname di bawah sini
  // butuh Suspense supaya halaman tetap bisa di-prerender (cacheComponents).
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PoProvider>{children}</PoProvider>
    </Suspense>
  );
}
