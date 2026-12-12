import { Suspense } from "react";

import { DirectorySkeleton, VendorDirectoryPage } from "./vendor-directory";

export default function VendorPage() {
  // `?po=&barang=` baru diketahui saat request, jadi butuh Suspense (cacheComponents).
  return (
    <Suspense fallback={<DirectorySkeleton />}>
      <VendorDirectoryPage />
    </Suspense>
  );
}
