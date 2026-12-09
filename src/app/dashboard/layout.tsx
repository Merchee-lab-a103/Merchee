import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { MeProvider } from "@/lib/api/use-me";
import { getServerSession } from "@/lib/auth-session";
import { demoAccounts, demoPoSlug, isDemoEnabled } from "@/lib/demo";

async function DashboardAccess({ children }: { children: ReactNode }) {
  await connection();
  if (isDemoEnabled()) {
    const session = await getServerSession();
    if (!session) redirect("/login");
    if (session.user.id === demoAccounts.BUYER.id)
      redirect(`/po/${demoPoSlug}`);
    if (session.user.id === demoAccounts.VENDOR.id)
      redirect("/vendor/pesanan");
  }
  return children;
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <MeProvider>
      <Suspense>
        <DashboardAccess>{children}</DashboardAccess>
      </Suspense>
    </MeProvider>
  );
}
