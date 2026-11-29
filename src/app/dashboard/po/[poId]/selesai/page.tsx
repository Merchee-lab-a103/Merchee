import { Suspense } from "react";

import { PoDone } from "./po-done";

// Datanya dimuat di browser; keluarkan dari validasi instant navigation (sama seperti halaman PO).
export const instant = false;

export default function SelesaiPage() {
  return (
    <Suspense>
      <PoDone />
    </Suspense>
  );
}
