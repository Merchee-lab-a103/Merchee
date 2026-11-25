import type { ReactNode } from "react";

import { PoProvider } from "./po-context";

export default function PoLayout({ children }: { children: ReactNode }) {
  return <PoProvider>{children}</PoProvider>;
}
