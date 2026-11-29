import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";

import { NewPoForm } from "./new-po-form";

export default function BuatPoPage() {
  return (
    <div className="flex min-h-dvh flex-col md:items-center md:gap-14 md:bg-[linear-gradient(180deg,#C9D8FF_0%,#E6EDFF_38%,var(--background)_72%)] md:px-8 md:pt-7 md:pb-16">
      <header className="bg-card flex items-center justify-between border-b px-4 py-3 md:w-full md:max-w-280 md:border-0 md:bg-transparent md:p-0">
        <div className="flex items-center gap-2.5">
          <Image
            src="/logo-temp.png"
            alt=""
            width={34}
            height={34}
            className="size-7 rounded-sm md:size-8.5"
          />
          <span className="text-[18px] font-extrabold tracking-[-0.02em] md:text-[22px]">
            Merchee
          </span>
        </div>
        <Link
          href="/dashboard"
          className="text-body-sm text-primary font-bold hover:underline"
        >
          Batal
        </Link>
      </header>
      <Suspense>
        <NewPoForm />
      </Suspense>
    </div>
  );
}
