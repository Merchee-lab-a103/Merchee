import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import Image from "next/image";

export function PublicShell({
  email,
  children,
}: {
  email?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col gap-7 bg-[linear-gradient(180deg,#C9D8FF_0%,#E6EDFF_38%,var(--background)_72%)] px-5 pt-5 pb-12 sm:gap-10 sm:px-8 sm:pt-7">
      <header className="mx-auto flex w-full max-w-280 items-center justify-between gap-4">
        <div className="flex flex-row items-center justify-center gap-2.5">
          <Image
            alt="logo"
            src="/logo-temp.png"
            width={40}
            height={40}
            className="size-10 rounded-md"
          />
          <h5 className="text-foreground font-extrabold">Merchee</h5>
        </div>
        {email && <SignedInAs email={email} className="hidden sm:inline" />}
      </header>
      {children}
    </div>
  );
}

export function SignedInAs({
  email,
  className,
}: {
  email: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-card text-label text-foreground-secondary sm:text-body-sm self-start rounded-full border px-3.5 py-2 sm:border-0 sm:bg-transparent sm:p-0",
        className,
      )}
    >
      <b className="text-foreground-secondary font-semibold">{email}</b>
    </span>
  );
}
