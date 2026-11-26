import type { ReactNode } from "react";

export const instant = false;

export default function BuyerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh w-full bg-[linear-gradient(180deg,#C9D8FF_0%,#E6EDFF_14%,var(--background)_35%)]">
      <main className="mx-auto flex w-full max-w-300 flex-col px-[clamp(1.25rem,4vw,2.5rem)] pt-[clamp(1.25rem,4vw,2.5rem)] pb-6 lg:pb-10">
        {children}
      </main>
    </div>
  );
}
