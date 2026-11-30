import Image from "next/image";

import { prisma } from "@/lib/prisma";

/** Header atas halaman pembeli di desktop: logo Merchee, lalu "{organisasi} / {PO}". */
export function TopBar({ label }: { label?: string }) {
  return (
    <header className="mb-10 hidden items-center justify-between gap-6 lg:flex">
      <div className="flex items-center gap-2.5">
        <Image
          src="/logo-temp.png"
          alt=""
          width={32}
          height={32}
          className="rounded-sm"
        />
        <span className="text-[22px] font-extrabold tracking-[-0.02em]">
          Merchee
        </span>
      </div>
      {label && (
        <p className="text-body-sm min-w-0 truncate font-bold">{label}</p>
      )}
    </header>
  );
}

export async function BuyerTopBar({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const po = await prisma.preOrder.findUnique({
    where: { publicSlug: slug },
    select: { title: true, organization: { select: { name: true } } },
  });
  return (
    <TopBar label={po ? `${po.organization.name} / ${po.title}` : undefined} />
  );
}
