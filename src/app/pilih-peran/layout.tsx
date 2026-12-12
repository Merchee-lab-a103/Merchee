import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth-session";

export const instant = false;

async function RoleSelectionAccess({ children }: { children: ReactNode }) {
  if (!(await getServerSession())?.user) {
    redirect("/login?callbackUrl=%2Fpilih-peran");
  }
  return children;
}

export default function RoleSelectionLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense>
      <RoleSelectionAccess>{children}</RoleSelectionAccess>
    </Suspense>
  );
}
