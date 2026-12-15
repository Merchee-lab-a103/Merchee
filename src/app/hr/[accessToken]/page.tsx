import { Suspense } from "react";

import { HrPortal } from "./hr-portal";

// Datanya dimuat di browser lewat token; keluarkan dari validasi instant navigation.
export const instant = false;

/** Halaman HR bidang. Akses lewat link khusus dari PIC, tanpa login. */
export default function HrPage() {
  return (
    <div className="flex min-h-dvh w-full bg-[linear-gradient(180deg,#C9D8FF_0%,#E6EDFF_14%,var(--background)_35%)]">
      <main className="mx-auto flex w-full max-w-md flex-col px-5 pt-5 pb-6 md:max-w-5xl md:px-8 md:pt-10 md:pb-10">
        <Suspense>
          <HrPortal />
        </Suspense>
      </main>
    </div>
  );
}
