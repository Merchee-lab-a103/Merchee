import type { ReactNode } from "react";

export const instant = false;

export default function BuyerLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-[linear-gradient(180deg,#C9D8FF_0%,#E6EDFF_14%,var(--background)_35%)] px-5 pt-5 pb-6">
      {children}
    </main>
  );
}
