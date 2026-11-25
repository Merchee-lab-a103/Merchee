import type { ReactNode } from "react";

import { MeProvider } from "@/lib/api/use-me";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <MeProvider>{children}</MeProvider>;
}
