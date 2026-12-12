import Link from "next/link";
import { redirect } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getServerSession } from "@/lib/auth-session";
import { type BuyerOrderListItem, listBuyerOrders } from "@/lib/buyer-orders";
import { rupiah, shortDate, shortDateTime } from "@/lib/format";
import { hasPaymentDeadlinePassed } from "@/lib/payment-proof";
import { cn } from "@/lib/utils";

import { summaryOptions } from "../po/[slug]/buyer-ui";
import { BuyerOrdersShell } from "./shell";

type Status = BuyerOrderListItem["status"];

/** Label sama dengan halaman status pesanan (/po/[slug]/pesanan). */
const statusBadge: Record<
  Status,
  [string, "default" | "info" | "warning" | "destructive" | "outline"]
> = {
  UNPAID: ["Belum bayar", "warning"],
  PENDING_VERIFICATION: ["Menunggu verifikasi", "info"],
  REJECTED: ["Bukti ditolak", "destructive"],
  PAID: ["Lunas", "default"],
  SENT_TO_VENDOR: ["Dipesan ke vendor", "default"],
  IN_PRODUCTION: ["Diproduksi", "default"],
  READY_FOR_PICKUP: ["Siap diambil", "default"],
  PICKED_UP: ["Sudah diambil", "outline"],
};

export default async function BuyerOrdersPage() {
  const session = await getServerSession();
  if (!session?.user) redirect("/login?callbackUrl=%2Fpesanan");

  const orders = await listBuyerOrders(session.user.id);
  const ongoing = orders.filter(({ status }) => status !== "PICKED_UP");
  const done = orders.filter(({ status }) => status === "PICKED_UP");

  return (
    <BuyerOrdersShell email={session.user.email}>
      {orders.length === 0 ? (
        <Card className="items-center gap-2.5 px-5 py-7 text-center lg:mx-auto lg:w-full lg:max-w-160 lg:p-10">
          <h2 className="text-h5">Belum ada pesanan</h2>
          <p className="text-body-sm text-foreground-secondary lg:text-body">
            Pesananmu muncul di sini setelah kamu pesan lewat link PO dari
            panitia.
          </p>
        </Card>
      ) : (
        <>
          <OrderSection title="Sedang berjalan" orders={ongoing} />
          <OrderSection title="Selesai" orders={done} />
        </>
      )}
    </BuyerOrdersShell>
  );
}

function OrderSection({
  title,
  orders,
}: {
  title: string;
  orders: BuyerOrderListItem[];
}) {
  if (!orders.length) return null;
  return (
    <section className="space-y-3 pt-2 lg:space-y-4 lg:pt-0">
      <h2 className="text-h6 flex items-center gap-2">
        {title}
        <span className="text-body-sm text-muted-foreground font-bold">
          {orders.length}
        </span>
      </h2>
      <ul className="grid gap-3 lg:grid-cols-2 lg:gap-6">
        {orders.map((order) => (
          <li key={order.id}>
            <OrderCard order={order} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function OrderCard({ order }: { order: BuyerOrderListItem }) {
  const [label, variant] = statusBadge[order.status];
  const { po } = order;

  // Judul: nama paket/barang pertama; sisanya cukup dihitung.
  const groups = [
    ...new Set(
      order.items.map((line) => line.package?.name ?? line.product.name),
    ),
  ];
  const name = groups.length
    ? groups[0] + (groups.length > 1 ? ` +${groups.length - 1} lainnya` : "")
    : "Pesanan";
  const items = order.items
    .map((line) =>
      [
        line.product.name + (line.quantity > 1 ? ` × ${line.quantity}` : ""),
        ...summaryOptions(line.selectedOptions, line.product.variants),
      ].join(" · "),
    )
    .join(", ");

  const [note, tone] = orderNote(order);
  return (
    <Card className="h-full gap-3 p-4.5 lg:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-label text-primary truncate font-semibold">
            {po.organization.name} · {po.title}
          </p>
          <p className="text-title truncate">{name}</p>
        </div>
        <Badge variant={variant} className="shrink-0">
          {label}
        </Badge>
      </div>
      {items && (
        <p className="text-body-sm text-foreground-secondary line-clamp-2">
          {items}
        </p>
      )}
      <div className="mt-auto flex flex-col gap-3 border-t pt-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-body font-bold tabular-nums">
            {rupiah(order.totalAmount)}
          </p>
          <p
            className={cn(
              "text-body-sm text-foreground-secondary",
              tone === "warning" && "text-warning",
              tone === "destructive" && "text-destructive",
            )}
          >
            {note}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={
            <Link href={`/po/${encodeURIComponent(po.publicSlug)}/pesanan`} />
          }
          className="shrink-0 max-lg:h-11 max-lg:w-full"
        >
          Lihat pesanan
        </Button>
      </div>
    </Card>
  );
}

/** Satu keterangan singkat sesuai status, mirip isi halaman status pesanan. */
function orderNote(
  order: BuyerOrderListItem,
): [string, "warning" | "destructive" | null] {
  const { po } = order;
  const ordered = `Dipesan ${shortDate(order.createdAt.toISOString())}`;
  switch (order.status) {
    case "UNPAID":
      return po.orderDeadline && !hasPaymentDeadlinePassed(po.orderDeadline)
        ? [
            `Bayar sebelum ${shortDateTime(po.orderDeadline.toISOString())}`,
            "warning",
          ]
        : [
            po.orderDeadline
              ? "Batas bayar sudah lewat. Kamu masih bisa bayar."
              : "Belum dibayar",
            "warning",
          ];
    case "PENDING_VERIFICATION":
      return ["Panitia sedang mengecek bukti bayar", null];
    case "REJECTED":
      return ["Unggah ulang bukti bayar", "destructive"];
    case "IN_PRODUCTION":
      return po.estimatedArrivalDate
        ? [
            `Perkiraan sampai ke panitia ${shortDate(po.estimatedArrivalDate.toISOString())}`,
            null,
          ]
        : ["Sedang dibuat vendor", null];
    case "READY_FOR_PICKUP":
      return po.distributionDate
        ? [`Ambil ${shortDate(po.distributionDate.toISOString())}`, null]
        : ["Ambil dari HR bidangmu", null];
    case "PICKED_UP":
      return order.claimedAt
        ? [`Diambil ${shortDate(order.claimedAt.toISOString())}`, null]
        : [ordered, null];
    default:
      return [ordered, null];
  }
}
