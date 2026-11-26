import { ArrowLeftIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getServerSession } from "@/lib/auth-session";
import { getBuyerOrder } from "@/lib/buyer-orders";
import { rupiah, shortDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  BuyerBrand,
  BuyerColumns,
  OrderSummary,
  summaryOptions,
  type SummaryItem,
} from "../buyer-ui";
import { PaymentProofDialog } from "./payment-proof-dialog";

const timeline = [
  ["UNPAID", "Belum bayar"],
  ["PENDING_VERIFICATION", "Menunggu verifikasi"],
  ["PAID", "Lunas"],
  ["SENT_TO_VENDOR", "Dikirim ke vendor"],
  ["IN_PRODUCTION", "Diproduksi"],
  ["READY_FOR_PICKUP", "Siap diambil"],
  ["PICKED_UP", "Sudah diambil"],
] as const;

export default async function BuyerOrderPage({
  params,
}: PageProps<"/po/[slug]/pesanan">) {
  const { slug } = await params;
  const buyerPath = `/po/${encodeURIComponent(slug)}`;
  const session = await getServerSession();
  if (!session?.user)
    redirect(
      `/login?callbackUrl=${encodeURIComponent(`${buyerPath}/pesanan`)}`,
    );

  const order = await getBuyerOrder(slug, session.user.id);
  if (!order) {
    return (
      <section className="mx-auto flex w-full max-w-115 flex-1 flex-col justify-center gap-4 text-center">
        <h1 className="text-h1-mobile">Belum ada pesanan</h1>
        <Button
          size="lg"
          nativeButton={false}
          render={<Link href={buyerPath} />}
        >
          Kembali ke PO
        </Button>
      </section>
    );
  }

  const standalone: SummaryItem[] = [];
  const packages = new Map<
    string,
    { id: string; name: string; amount: number; items: SummaryItem[] }
  >();
  for (const line of order.items) {
    const item = {
      id: line.id,
      name: line.product.name,
      quantity: line.quantity,
      options: summaryOptions(line.selectedOptions, line.product.variants),
    };
    if (line.package) {
      const { id, name, packagePrice } = line.package;
      const group = packages.get(id) ?? {
        id,
        name,
        amount: packagePrice,
        items: [],
      };
      group.items.push(item);
      packages.set(id, group);
    } else {
      standalone.push({
        ...item,
        amount: line.quantity * line.unitPriceSnapshot,
      });
    }
  }
  const [singlePackage] = packages.values();
  if (packages.size === 1 && singlePackage) {
    singlePackage.amount =
      order.totalAmount -
      standalone.reduce((sum, line) => sum + (line.amount ?? 0), 0);
  }
  const statusHistory = new Map(
    order.statusHistory.map(({ status, createdAt }) => [status, createdAt]),
  );
  if (!statusHistory.has("UNPAID"))
    statusHistory.set("UNPAID", order.createdAt);
  if (!statusHistory.has("PENDING_VERIFICATION") && order.proofUploadedAt)
    statusHistory.set("PENDING_VERIFICATION", order.proofUploadedAt);

  const currentStatus =
    order.status === "REJECTED" ? "PENDING_VERIFICATION" : order.status;
  const currentStep = timeline.findIndex(
    ([status]) => status === currentStatus,
  );
  const heading =
    order.status === "REJECTED" ? "Bukti ditolak" : timeline[currentStep][1];

  return (
    <div className="space-y-4 lg:space-y-6">
      <header className="space-y-1.5">
        <Link
          href="/pilih-peran"
          className="text-body-sm text-primary inline-flex min-h-11 items-center gap-2 font-bold hover:underline"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          Ke halaman pilih peran
        </Link>
        <BuyerBrand>{order.po.title}</BuyerBrand>
        <h1 className="text-h1-mobile lg:text-h1">{heading}</h1>
      </header>
      <BuyerColumns>
        <div className="min-w-0 space-y-4">
          {order.status === "UNPAID" && (
            <>
              <p className="bg-warning-tint text-warning text-body-sm rounded-lg p-4">
                <strong className="block">Pesananmu sudah tersimpan</strong>
                {order.po.orderDeadline &&
                  `Bayar sebelum ${shortDateTime(order.po.orderDeadline.toISOString())}`}
              </p>
              <Button
                size="lg"
                className="w-full"
                nativeButton={false}
                render={<Link href={`${buyerPath}/bayar`} />}
              >
                Bayar {rupiah(order.totalAmount)}
              </Button>
            </>
          )}
          {order.status === "PENDING_VERIFICATION" && (
            <Card className="gap-2 p-4">
              <p className="text-foreground-secondary">
                {order.proofUploadedAt &&
                  `Bukti dikirim ${shortDateTime(order.proofUploadedAt.toISOString())}. `}
                Panitia sedang mengecek.
              </p>
              {order.proofUploadedAt && (
                <PaymentProofDialog orderId={order.id} />
              )}
            </Card>
          )}
          {order.status === "REJECTED" && (
            <Card className="border-destructive gap-2 p-4">
              <p className="text-destructive font-bold">Alasan dari panitia</p>
              {order.rejectionReason && <p>{order.rejectionReason}</p>}
              {order.po.orderDeadline && (
                <p className="text-muted-foreground">
                  Batas bayar{" "}
                  {shortDateTime(order.po.orderDeadline.toISOString())}
                </p>
              )}
              <Button
                size="lg"
                nativeButton={false}
                render={<Link href={`${buyerPath}/bayar`} />}
              >
                Unggah ulang bukti
              </Button>
            </Card>
          )}
          <Card className="gap-3 p-4">
            <h2 className="text-title">Status</h2>
            <ol className="space-y-0">
              {timeline.map(([status, label], index) => {
                const active = index === currentStep;
                const rejected = active && order.status === "REJECTED";
                const stepStatus = rejected ? "REJECTED" : status;
                const date =
                  index <= currentStep ? statusHistory.get(stepStatus) : null;
                const completed = Boolean(date) && index < currentStep;
                const previousRejection =
                  status === "PENDING_VERIFICATION" &&
                  !rejected &&
                  index <= currentStep
                    ? statusHistory.get("REJECTED")
                    : null;
                return (
                  <li
                    key={status}
                    aria-current={active ? "step" : undefined}
                    className="flex min-h-9 gap-3"
                  >
                    <div className="flex w-5 shrink-0 flex-col items-center">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "border-input bg-card grid size-5 shrink-0 place-items-center rounded-full border-2",
                          active &&
                            (rejected
                              ? "border-destructive bg-destructive text-card"
                              : "border-primary bg-primary"),
                          completed &&
                            "bg-foreground text-card border-foreground",
                        )}
                      >
                        {completed && <CheckIcon className="size-3" />}
                        {rejected && (
                          <span className="text-xs font-bold">!</span>
                        )}
                      </span>
                      {index < timeline.length - 1 && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "w-px flex-1",
                            completed ? "bg-foreground" : "bg-border",
                          )}
                        />
                      )}
                    </div>
                    <div className="pb-2">
                      <p
                        className={cn(
                          "text-body-sm text-foreground-secondary",
                          (active || completed) &&
                            "text-foreground font-extrabold",
                          rejected && "text-destructive",
                        )}
                      >
                        {rejected ? "Bukti ditolak" : label}
                      </p>
                      {date && (
                        <p className="text-caption text-muted-foreground">
                          {status === "UNPAID" && "Dipesan "}
                          <time dateTime={date.toISOString()}>
                            {shortDateTime(date.toISOString())}
                          </time>
                        </p>
                      )}
                      {previousRejection && (
                        <p className="text-caption text-muted-foreground">
                          Bukti sebelumnya ditolak{" "}
                          <time dateTime={previousRejection.toISOString()}>
                            {shortDateTime(previousRejection.toISOString())}
                          </time>
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>
        <OrderSummary
          title="Pesanan kamu"
          packages={Array.from(packages.values())}
          standalone={standalone}
          total={order.totalAmount}
        />
      </BuyerColumns>
    </div>
  );
}
