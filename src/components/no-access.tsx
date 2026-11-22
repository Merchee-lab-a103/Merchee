"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockKeyholeIcon } from "lucide-react";

import { PublicShell, SignedInAs } from "@/components/public-shell";
import { Button } from "@/components/ui/button";
import { signOut, useSession } from "@/lib/auth-client";

/** Tampilkan saat API membalas 403 (mis. dashboard PO milik orang lain). */
export function NoAccess() {
  const router = useRouter();
  const email = useSession().data?.user.email;

  async function switchAccount() {
    await signOut();
    router.replace(
      `/login?callbackUrl=${encodeURIComponent(location.pathname)}`,
    );
  }

  return (
    <PublicShell email={email}>
      <main className="mx-auto flex w-full max-w-280 flex-1 flex-col justify-center gap-3.5 pb-16 sm:gap-5">
        <span className="bg-card text-accent-foreground shadow-card-raised hidden size-18 items-center justify-center rounded-[22px] border sm:flex">
          <LockKeyholeIcon className="size-8" />
        </span>
        {email && <SignedInAs email={email} className="sm:hidden" />}
        <h1 className="max-w-170 text-[30px] leading-[1.1] font-extrabold tracking-[-0.03em] sm:text-[44px] sm:leading-[1.08]">
          Kamu tidak punya akses ke dashboard PO ini
        </h1>
        <p className="text-body-lg text-foreground-secondary max-w-135 sm:text-[18px] sm:leading-[1.55]">
          Dashboard hanya bisa dibuka PIC yang membuat PO-nya. Kalau kamu
          pembeli, pesananmu ada di “Pesanan saya”.
        </p>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href="/pesanan" />}
          >
            Lihat pesanan saya
          </Button>
          <Button size="lg" variant="outline" onClick={switchAccount}>
            Masuk dengan akun lain
          </Button>
        </div>
      </main>
    </PublicShell>
  );
}
