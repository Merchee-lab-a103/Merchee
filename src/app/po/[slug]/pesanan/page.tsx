import { ArrowLeftIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getServerSession } from "@/lib/auth-session";
import { getBuyerOrderDetails } from "@/lib/buyer-orders";
import {
  canChangeOrderOptions,
  hasEditableSize,
  isRecord,
} from "@/lib/buyer-variants";
import { rupiah, shortDateTime, waLink } from "@/lib/format";
import { hasPaymentDeadlinePassed } from "@/lib/payment-proof";
import { checkWhatsapp } from "@/lib/po-rules";
import { cn } from "@/lib/utils";

import {
  BuyerBrand,
  BuyerColumns,
  OrderSummary,
  summaryOptions,
  type SummaryItem,
} from "../buyer-ui";
import { PaymentProofDialog } from "./payment-proof-dialog";
import { SizeChange } from "./size-change";

const timeline = [
  ["UNPAID", "Belum bayar"],
  ["PENDING_VERIFICATION", "Menunggu verifikasi"],
  ["PAID", "Lunas"],
  ["SENT_TO_VENDOR", "Dikirim ke vendor"],
  ["IN_PRODUCTION", "Diproduksi"],
  ["READY_FOR_PICKUP", "Siap diambil"],
  ["PICKED_UP", "Sudah diambil"],
] as const;

const scheduleDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Jakarta",
});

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

  const order = await getBuyerOrderDetails(slug, session.user.id);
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
  if (order.status === "PICKED_UP" && order.claimedAt)
    statusHistory.set("PICKED_UP", order.claimedAt);

  const currentStatus =
    order.status === "REJECTED" ? "PENDING_VERIFICATION" : order.status;
  const currentStep = timeline.findIndex(
    ([status]) => status === currentStatus,
  );
  const heading =
    order.status === "REJECTED" ? "Bukti ditolak" : timeline[currentStep][1];
  const { distributionDate, distributionLocation } = order.po;
  const pickupLocation = distributionLocation?.trim();
  const hrName = order.subsection?.hrName.trim();
  const hrWhatsapp = order.subsection?.hrWhatsapp.trim();
  const whatsapp =
    hrWhatsapp && !checkWhatsapp(hrWhatsapp) ? waLink(hrWhatsapp) : null;
  const { claimedAt } = order;
  const deadline = order.po.orderDeadline;
  const deadlinePassed = hasPaymentDeadlinePassed(deadline);
  const sizeDeadline = order.po.sizeChangeDeadline;
  const editableItems = canChangeOrderOptions(order.status, order.po)
    ? order.items.flatMap((line) => {
        const { name, variants } = line.product;
        if (!hasEditableSize(variants)) return [];
        const saved = isRecord(line.selectedOptions)
          ? line.selectedOptions
          : {};
        const current = Object.fromEntries(
          variants.flatMap(({ typeName }) => {
            const option = saved[typeName];
            return typeof option === "string" ? [[typeName, option]] : [];
          }),
        );
        if (
          !variants.some(({ typeName, options }) =>
            options.some((option) => option !== current[typeName]),
          )
        )
          return [];
        return [
          {
            id: line.id,
            name,
            packageName: line.package?.name ?? null,
            quantity: line.quantity,
            variants,
            current,
          },
        ];
      })
    : [];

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
          {sizeDeadline && editableItems.length > 0 && (
            <SizeChange
              key={sizeDeadline.toISOString()}
              orderId={order.id}
              deadline={sizeDeadline.toISOString()}
              revision={order.optionsUpdatedAt?.toISOString() ?? null}
              items={editableItems}
            />
          )}
          {order.status === "UNPAID" && (
            <>
              <p className="bg-warning-tint text-warning text-body-sm rounded-lg p-4">
                <strong className="block">Pesananmu sudah tersimpan</strong>
                {deadline &&
                  (deadlinePassed
                    ? `Batas bayar ${shortDateTime(deadline.toISOString())} sudah lewat. Kamu masih bisa bayar.`
                    : `Bayar sebelum ${shortDateTime(deadline.toISOString())}`)}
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
              {deadline && (
                <p className="text-muted-foreground">
                  Batas bayar {shortDateTime(deadline.toISOString())}
                  {deadlinePassed &&
                    " sudah lewat. Kamu masih bisa unggah ulang bukti."}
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
          {(order.status === "READY_FOR_PICKUP" ||
            order.status === "PICKED_UP") && (
            <Card className="bg-foreground text-card gap-3 border-transparent p-5 wrap-break-word">
              {order.status === "READY_FOR_PICKUP" ? (
                <>
                  <h2 className="font-extrabold">
                    {order.subsection
                      ? `Ambil dari HR ${order.subsection.name}`
                      : "Informasi pengambilan"}
                  </h2>
                  {hrName && <p>{hrName}</p>}
                  {distributionDate || pickupLocation ? (
                    <p>
                      {distributionDate && (
                        <time dateTime={distributionDate.toISOString()}>
                          {scheduleDate.format(distributionDate)}
                        </time>
                      )}
                      {distributionDate && pickupLocation && " · "}
                      {pickupLocation}
                    </p>
                  ) : (
                    <p>Jadwal dan lokasi pengambilan belum tersedia.</p>
                  )}
                </>
              ) : (
                <>
                  <h2 className="font-extrabold">Pengambilan tercatat</h2>
                  {claimedAt && (
                    <p>
                      Diambil{" "}
                      <time dateTime={claimedAt.toISOString()}>
                        {shortDateTime(claimedAt.toISOString())}
                      </time>
                    </p>
                  )}
                  {order.subsection && hrName && (
                    <p>
                      HR {order.subsection.name} · {hrName}
                    </p>
                  )}
                </>
              )}
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "md" }),
                    "h-auto min-h-11 self-start py-2 whitespace-normal",
                  )}
                >
                  Chat {hrName || "HR"} di WhatsApp
                </a>
              )}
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
                      {active && status === "IN_PRODUCTION" && (
                        <p className="text-caption text-muted-foreground">
                          {order.estimatedArrivalDate ? (
                            <>
                              Perkiraan sampai ke panitia{" "}
                              <time
                                dateTime={order.estimatedArrivalDate.toISOString()}
                              >
                                {scheduleDate.format(
                                  order.estimatedArrivalDate,
                                )}
                              </time>
                            </>
                          ) : (
                            "Perkiraan sampai ke panitia belum tersedia."
                          )}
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
