import { Suspense } from "react";
import type { Metadata } from "next";
import { Loader2Icon } from "lucide-react";

import { PublicShell } from "@/components/public-shell";
import { ContinueAfterLogin } from "./continue-after-login";

export const metadata: Metadata = {
  title: "Masuk · Merchee",
};

function Waiting() {
  return (
    <main
      aria-live="polite"
      className="text-foreground-secondary mx-auto flex w-full max-w-280 flex-1 flex-col items-center justify-center gap-3 pb-16"
    >
      <Loader2Icon className="text-primary size-8 animate-spin" />
      <p className="text-body">Menyiapkan akunmu…</p>
    </main>
  );
}

/** Halaman antara: dibuka otomatis setelah login Google berhasil. */
export default function ContinueAfterLoginPage() {
  return (
    <PublicShell>
      <Waiting />
      <Suspense>
        <ContinueAfterLogin />
      </Suspense>
    </PublicShell>
  );
}
