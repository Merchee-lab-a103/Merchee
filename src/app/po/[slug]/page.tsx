import { Clock3Icon } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { getServerSession, requirePoOwner } from "@/lib/auth-session";
import { getBuyerCatalog, getBuyerOrder } from "@/lib/buyer-orders";
import { shortDateTime } from "@/lib/format";

import { BuyerBrand } from "./buyer-ui";
import { Checkout } from "./checkout";

export default async function BuyerPage({ params }: PageProps<"/po/[slug]">) {
  const { slug } = await params;
  const buyerPath = `/po/${encodeURIComponent(slug)}`;
  const session = await getServerSession();
  if (!session?.user)
    redirect(`/login?callbackUrl=${encodeURIComponent(buyerPath)}`);

  const [catalog, order] = await Promise.all([
    getBuyerCatalog(slug),
    getBuyerOrder(slug, session.user.id),
  ]);
  if (order) redirect(`${buyerPath}/pesanan`);
  if (!catalog) notFound();

  if (!catalog.open || catalog.targetType !== "STAFF") {
    const closeDate = catalog.closedAt ?? catalog.orderDeadline;
    return (
      <>
        <BuyerBrand>{catalog.organization.name}</BuyerBrand>
        <section className="mx-auto flex w-full max-w-115 flex-1 flex-col justify-center gap-4 pb-12 text-center">
          <div className="bg-card text-primary shadow-card mx-auto grid size-17 place-items-center rounded-2xl">
            <Clock3Icon aria-hidden="true" className="size-7" />
          </div>
          <div className="space-y-1">
            <h1 className="text-h1-mobile lg:text-h1">
              {catalog.open ? "Pemesanan belum tersedia" : "PO sudah ditutup"}
            </h1>
            <p className="text-body-sm text-muted-foreground">
              {catalog.title}
              {!catalog.open &&
                closeDate &&
                ` · tutup ${shortDateTime(closeDate)}`}
            </p>
          </div>
          <div className="grid gap-2.5">
            <Button
              size="lg"
              nativeButton={false}
              render={<Link href={`${buyerPath}/pesanan`} />}
            >
              Lihat pesanan saya
            </Button>
            <Button
              size="lg"
              variant="outline"
              disabled
              title="Kontak panitia belum tersedia"
            >
              Tanya panitia
            </Button>
          </div>
        </section>
      </>
    );
  }

  // PIC tidak boleh memesan dari PO-nya sendiri; `po` hanya terisi untuk PIC pemilik PO ini.
  const { po: ownPo } = await requirePoOwner(catalog.id);

  const daysLeft = Math.max(
    1,
    Math.ceil((Date.parse(catalog.orderDeadline!) - Date.now()) / 86_400_000),
  );
  return (
    <Checkout
      catalog={catalog}
      initialName={session.user.name}
      daysLeft={daysLeft}
      isOwner={!!ownPo}
    />
  );
}
