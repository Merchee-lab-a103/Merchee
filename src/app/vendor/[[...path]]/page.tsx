import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRightIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getServerSession } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { progressOf } from "@/lib/production-progress";
import { Availability } from "@/modules/vendor/availability";
import { OrderDetail } from "@/modules/vendor/order";
import { ProfileForm } from "@/modules/vendor/profile";
import { QuoteDetail } from "@/modules/vendor/quote";
import {
  displayDate,
  displayLongDate,
  stateLabel,
  type Item,
  type ProductRule,
} from "@/modules/vendor/model";
import { VendorHeading, type DesignFile } from "@/modules/vendor/portal-ui";
import { readInvitation } from "@/modules/vendor/service";
import { VendorShell, VendorWelcome } from "@/modules/vendor/shell";
import { card } from "@/modules/vendor/styles";

export const instant = false;

async function designFiles(items: Item[], path: string): Promise<DesignFile[]> {
  const keys = [
    ...new Set(
      items.flatMap((item) => (item.designKey ? [item.designKey] : [])),
    ),
  ];
  if (!keys.length) return [];
  const assets = await prisma.portalVendorAsset.findMany({
    where: { id: { in: keys } },
    select: { id: true, fileName: true },
  });
  return assets.map((asset) => ({
    name: asset.fileName,
    href: `/api/vendor/${path}/desain-${items.findIndex(({ designKey }) => designKey === asset.id)}`,
  }));
}

export default async function VendorPage({
  params,
}: PageProps<"/vendor/[[...path]]">) {
  const { path = [] } = await params;
  const [section, id] = path;
  if (path.length > 2) notFound();
  const session = await getServerSession();
  if (!session)
    redirect(
      `/login?callbackUrl=${encodeURIComponent("/vendor/" + path.map(encodeURIComponent).join("/"))}`,
    );
  const user = session.user;
  const profile = await prisma.portalVendorProfile.findUnique({
    where: { userId: user.id },
  });
  if (!section) redirect(profile ? "/vendor/pesanan" : "/vendor/daftar");
  const invitation =
    section === "undangan" && id ? await readInvitation(user, id) : null;
  if (section === "undangan" && !invitation) notFound();
  if (invitation || (section === "daftar" && !id && !profile)) {
    const items = invitation ? (invitation.items as unknown as Item[]) : [];
    const quantities = new Map<string, number>();
    for (const item of items)
      quantities.set(item.name, (quantities.get(item.name) ?? 0) + item.qty);
    return (
      <VendorWelcome>
        <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:items-start md:gap-10">
          <section className="grid gap-3.5 md:gap-5 md:pt-5">
            <h1
              className="text-h1-mobile md:text-display"
              aria-label={
                invitation
                  ? `${invitation.requester} mengundang kamu jadi vendor`
                  : undefined
              }
            >
              {invitation ? (
                <>
                  {invitation.requester} mengundang kamu jadi{" "}
                  <span className="text-primary">vendor</span>
                </>
              ) : (
                "Daftar vendor"
              )}
            </h1>
            {invitation && (
              <>
                <section className="bg-foreground text-card md:bg-card md:text-foreground shadow-card grid gap-2 rounded-xl border p-4 md:p-5">
                  <h2 className="text-label text-ring md:text-accent-foreground font-semibold">
                    Pesanan yang menunggu kamu
                  </h2>
                  <p className="text-h6 md:text-h5">{invitation.title}</p>
                  <dl className="text-label flex flex-wrap gap-x-5 gap-y-2">
                    {[...quantities].map(([name, qty]) => (
                      <div
                        key={name}
                        className="md:flex md:items-baseline md:gap-1.5"
                      >
                        <dt>{name}</dt>
                        <dd className="font-bold">{qty} pcs</dd>
                      </div>
                    ))}
                    <div className="md:flex md:items-baseline md:gap-1.5">
                      <dt>Sampai sebelum</dt>
                      <dd className="font-bold">
                        {displayDate(invitation.dueDate)}
                      </dd>
                    </div>
                  </dl>
                </section>
                <p className="text-foreground-secondary text-body-sm hidden max-w-md md:block">
                  Setelah daftar, pesanan ini langsung muncul di dashboard
                  Vendor.
                </p>
              </>
            )}
          </section>
          <ProfileForm
            email={user.email}
            profile={profile}
            token={invitation ? id : undefined}
          />
        </div>
      </VendorWelcome>
    );
  }
  if (!profile) redirect("/vendor/daftar");
  if (section === "daftar") redirect("/vendor/pesanan");

  const ownerId = user.id;
  const openQuotes = await prisma.portalVendorQuote.count({
    where: { ownerId, state: "OPEN" },
  });
  let content;
  if (section === "profil" && !id) {
    content = (
      <>
        <VendorHeading title="Profil vendor" />
        <div className="w-full max-w-144">
          <ProfileForm email={user.email} profile={profile} />
        </div>
      </>
    );
  } else if (section === "ketersediaan" && !id) {
    const orders = await prisma.portalVendorOrder.findMany({
      where: { ownerId, state: { notIn: ["NEW", "REJECTED"] } },
      select: { startDate: true, dueDate: true, shippedAt: true, items: true },
    });
    content = (
      <Availability
        capacity={profile.capacity}
        closedDates={profile.closedDates as string[]}
        products={profile.products as unknown as ProductRule[]}
        orders={orders}
      />
    );
  } else if (section === "pesanan" && id) {
    const order = await prisma.portalVendorOrder.findFirst({
      where: { id, ownerId },
    });
    if (!order) notFound();
    const files = await designFiles(
      order.items as unknown as Item[],
      `pesanan/${id}`,
    );
    content = <OrderDetail key={id} order={order} files={files} />;
  } else if (section === "penawaran" && id) {
    const quote = await prisma.portalVendorQuote.findFirst({
      where: { id, ownerId },
    });
    if (!quote) notFound();
    const files = await designFiles(
      quote.items as unknown as Item[],
      `penawaran/${id}`,
    );
    content = (
      <QuoteDetail
        key={id}
        quote={quote}
        closedDates={profile.closedDates as string[]}
        files={files}
      />
    );
  } else if (section === "pesanan" || section === "penawaran") {
    const orders = section === "pesanan";
    const select = {
      id: true,
      title: true,
      dueDate: true,
      state: true,
      items: true,
    } as const;
    const orderBy = [{ dueDate: "asc" as const }, { id: "asc" as const }];
    const rows = orders
      ? (
          await prisma.portalVendorOrder.findMany({
            where: { ownerId },
            orderBy,
          })
        ).map(({ id, title, dueDate, state, items, ...order }) => {
          const progress = progressOf({ state, dueDate, ...order });
          // Vendor sudah bilang DP/pelunasan belum masuk: tinggal menunggu
          // bukti baru dari PIC, jadi tidak perlu dijawab vendor.
          const waiting =
            (state === "DP" && progress.dp.status === "NOT_RECEIVED") ||
            (state === "SHIPPED" && progress.final.status === "NOT_RECEIVED");
          return { id, title, dueDate, state, items, waiting };
        })
      : (
          await prisma.portalVendorQuote.findMany({
            where: { ownerId },
            orderBy,
            select,
          })
        ).map((quote) => ({ ...quote, waiting: false }));
    content = (
      <>
        <VendorHeading title={orders ? "Pesanan" : "Penawaran"} />
        {rows.length === 0 ? (
          <p className={`${card} text-muted-foreground`}>
            {orders ? "Belum ada pesanan." : "Belum ada permintaan penawaran."}
          </p>
        ) : (
          <ul className="grid gap-3">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/vendor/${section}/${row.id}`}
                  className={`${card} hover:border-primary flex flex-wrap items-center justify-between gap-3`}
                >
                  <div className="min-w-0">
                    <strong className="text-h6 break-words">{row.title}</strong>
                    <p className="text-muted-foreground text-label">
                      {(row.items as unknown as Item[]).reduce(
                        (sum, item) => sum + item.qty,
                        0,
                      )}{" "}
                      pcs · Sampai sebelum {displayLongDate(row.dueDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {/* Kuning = perlu dijawab vendor (bukti DP/permintaan baru). */}
                    <Badge
                      variant={
                        row.waiting
                          ? "outline"
                          : row.state === "DP" || row.state === "OPEN"
                            ? "warning"
                            : "info"
                      }
                    >
                      {row.waiting
                        ? "Menunggu bukti baru"
                        : stateLabel(row.state)}
                    </Badge>
                    <ChevronRightIcon className="size-4" aria-hidden="true" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  } else notFound();

  return (
    <VendorShell
      section={section}
      account={{ name: profile.name, city: profile.city }}
      openQuotes={openQuotes}
    >
      {content}
    </VendorShell>
  );
}
