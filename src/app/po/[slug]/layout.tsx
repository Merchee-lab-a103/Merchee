import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";

import { DemoSignOut } from "@/components/demo-login";
import { Button } from "@/components/ui/button";
import { getServerSession } from "@/lib/auth-session";
import { demoAccounts, isDemoEnabled } from "@/lib/demo";
import { BuyerTopBar, TopBar } from "./buyer-top-bar";

export const instant = false;

async function BuyerDemoControls() {
  await connection();
  if (!isDemoEnabled()) return null;

  const session = await getServerSession();
  return (
    <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
      {session?.user.id === demoAccounts.BUYER.id && (
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href="/pesanan" />}
        >
          Pesanan saya
        </Button>
      )}
      <DemoSignOut />
    </div>
  );
}

export default function BuyerLayout({
  children,
  params,
}: LayoutProps<"/po/[slug]">) {
  return (
    <div className="flex min-h-dvh w-full bg-[linear-gradient(180deg,#C9D8FF_0%,#E6EDFF_14%,var(--background)_35%)]">
      <main className="mx-auto flex w-full max-w-360 flex-col px-[clamp(1.25rem,4vw,2.5rem)] pt-[clamp(1.25rem,4vw,2.5rem)] pb-6 lg:px-20 lg:pt-7 lg:pb-12">
        {/* Nama PO diambil saat request, jadi header-nya di dalam Suspense. */}
        <Suspense fallback={<TopBar />}>
          <BuyerTopBar params={params} />
        </Suspense>
        <Suspense>
          <BuyerDemoControls />
        </Suspense>
        {children}
      </main>
    </div>
  );
}
