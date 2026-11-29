import { Suspense } from "react";

import { PrintDistribution } from "./print-distribution";

// Datanya dimuat di browser; keluarkan dari validasi instant navigation (sama seperti halaman PO).
export const instant = false;

export default function CetakPembagianPage() {
  return (
    <Suspense>
      <PrintDistribution />
    </Suspense>
  );
}
