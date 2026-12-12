import Link from "next/link";
import { redirect } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getServerSession } from "@/lib/auth-session";
import { type BuyerOrderListItem, listBuyerOrders } from "@/lib/buyer-orders";
import {
  canChangeOrderOptions,
  hasEditableSize,
  isRecord,
} from "@/lib/buyer-variants";
import { demoAccounts, demoPoSlug, isDemoEnabled } from "@/lib/demo";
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
  const isDemoBuyer =
    isDemoEnabled() && session.user.id === demoAccounts.BUYER.id;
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
          {isDemoBuyer && (
            <Button
              className="mt-2"
              nativeButton={false}
              render={<Link href={`/po/${demoPoSlug}`} />}
            >
              Buka PO demo
            </Button>
          )}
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

/** Baris barang yang ditampilkan di kartu; sisanya cukup dihitung. */
const MAX_LINES = 3;

function OrderCard({ order }: { order: BuyerOrderListItem }) {
  const [label, variant] = statusBadge[order.status];
  const { po } = order;

  // Judul: nama paket/barang pertama; sisanya cukup dihitung.
  const groups = [
    ...new Set(
      order.items.map((line) => line.package?.name ?? line.product.name),
    ),
  ];
  const lines = order.items.map((line) => ({
    id: line.id,
    name: line.product.name + (line.quantity > 1 ? ` × ${line.quantity}` : ""),
    options: summaryOptions(line.selectedOptions, line.product.variants),
  }));
  // Satu barang tanpa varian: cukup di judul, tidak perlu diulang di daftar.
  const [only] = lines;
  const single =
    lines.length === 1 && !only.options.length && !order.items[0].package;
  const name = single
    ? only.name
    : groups.length
      ? groups[0] + (groups.length > 1 ? ` +${groups.length - 1} lainnya` : "")
      : "Pesanan";
  const shown = single ? [] : lines.slice(0, MAX_LINES);
  const hidden = single ? 0 : lines.length - shown.length;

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
      {shown.length > 0 && (
        <ul className="text-body-sm space-y-0.5">
          {shown.map((line) => (
            <li key={line.id} className="flex min-w-0 items-baseline gap-2">
              <span className="text-foreground-secondary max-w-3/5 shrink-0 truncate font-semibold">
                {line.name}
              </span>
              {line.options.length > 0 && (
                <span className="text-muted-foreground min-w-0 truncate">
                  {line.options.join(" · ")}
                </span>
              )}
            </li>
          ))}
          {hidden > 0 && (
            <li className="text-muted-foreground">+{hidden} barang lain</li>
          )}
        </ul>
      )}
      <div className="mt-auto flex flex-col gap-3 border-t pt-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-body font-bold tabular-nums">
            {rupiah(order.totalAmount)}
          </p>
          <p
            className={cn(
              "text-body-sm text-foreground-secondary",
              tone === "primary" && "text-primary font-semibold",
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
): [string, "primary" | "warning" | "destructive" | null] {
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
    case "PAID":
      return po.sizeChangeDeadline && canChangeSize(order)
        ? [
            `Bisa ganti ukuran sampai ${shortDateTime(po.sizeChangeDeadline.toISOString())}`,
            "primary",
          ]
        : [ordered, null];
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

/**
 * Aturan sama dengan tombol "Ganti ukuran" di halaman status: pesanan lunas, PO masih
 * dibuka, batas ganti ukuran belum lewat, dan ada barang dengan ukuran lain yang bisa dipilih.
 */
function canChangeSize(order: BuyerOrderListItem) {
  if (!canChangeOrderOptions(order.status, order.po)) return false;
  return order.items.some(({ product: { variants }, selectedOptions }) => {
    if (!hasEditableSize(variants)) return false;
    const saved = isRecord(selectedOptions) ? selectedOptions : {};
    return variants.some(({ typeName, options }) =>
      options.some((option) => option !== saved[typeName]),
    );
  });
}
