import Image from "next/image";
import type { ReactNode } from "react";

import { SignOutButton } from "./sign-out-button";

/** Kerangka halaman "Pesanan saya": logo, akun, dan judul. Latar sama dengan halaman pembeli. */
export function BuyerOrdersShell({
  email,
  children,
}: {
  email?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh w-full bg-[linear-gradient(180deg,#C9D8FF_0%,#E6EDFF_14%,var(--background)_35%)]">
      <main className="mx-auto flex w-full max-w-360 flex-col gap-4 px-[clamp(1.25rem,4vw,2.5rem)] pt-[clamp(1.25rem,4vw,2.5rem)] pb-8 lg:gap-8 lg:px-20 lg:pt-7 lg:pb-12">
        <header className="flex items-center justify-between gap-4 lg:h-15">
          <div className="flex items-center gap-2 lg:gap-2.5">
            <Image
              src="/logo.svg"
              alt=""
              width={32}
              height={32}
              className="size-7 rounded-sm lg:size-8"
            />
            <span className="text-title lg:text-[22px] lg:tracking-[-0.02em]">
              Merchee
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-4">
            {email && (
              <span className="text-body-sm hidden truncate font-bold lg:inline">
                {email}
              </span>
            )}
            <SignOutButton />
          </div>
        </header>
        <div className="space-y-1.5 lg:space-y-2">
          <p className="text-label text-primary hidden font-semibold lg:block">
            Pembeli
          </p>
          <h1 className="text-h1-mobile lg:text-h1">Pesanan saya</h1>
          <p className="text-body-sm text-foreground-secondary lg:text-body">
            Semua merch yang kamu pesan lewat Merchee.
            <span className="hidden lg:inline">
              {" "}
              Buka pesanan untuk lihat status, bayar, atau ganti ukuran.
            </span>
          </p>
        </div>
        {children}
      </main>
    </div>
  );
}
