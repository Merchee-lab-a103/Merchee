import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";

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
import { buyerProduction } from "@/lib/vendor-portal-link";

import {
  BuyerBrand,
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
  ["SENT_TO_VENDOR", "Dipesan ke vendor"],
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
  // PO umum: pembeli menunjukkan QR, panitia memindainya dengan kamera HP dan
  // langsung membuka halaman "Tandai diambil" (hi-fi 25b dan 35e).
  const pickupQr =
    order.po.targetType === "GENERAL" && order.status === "READY_FOR_PICKUP"
      ? await QRCode.toString(
          new URL(
            `/dashboard/po/${encodeURIComponent(order.po.id)}/pembagian/ambil/${encodeURIComponent(order.id)}`,
            await appOrigin(),
          ).href,
          { type: "svg", margin: 0, errorCorrectionLevel: "M" },
        )
      : null;
  // Tahap dari portal vendor Merchee; vendor manual hanya punya perkiraan PIC.
  const production =
    order.status === "IN_PRODUCTION"
      ? await buyerProduction(order.id, order.po.id)
      : null;
  const arrival = production
    ? new Date(`${production.dueDate}T00:00:00+07:00`)
    : order.estimatedArrivalDate;
  const stageText = production
    ? production.stage
      ? `${production.stage} · tahap ${production.step} dari ${production.total}`
      : "Menunggu vendor mulai mengerjakan"
    : null;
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
        <BuyerBrand>{order.po.title}</BuyerBrand>
        <h1 className="text-h1-mobile lg:text-h1">{heading}</h1>
      </header>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(19rem,34%)] lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-4 empty:hidden lg:col-start-2 lg:row-start-2">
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
          {order.status === "IN_PRODUCTION" && (
            <Card className="gap-1.5 p-4">
              <p className="font-extrabold">
                {stageText ?? "Pesananmu sedang dibuat vendor"}
              </p>
              <p className="text-foreground-secondary">
                {arrival ? (
                  <>
                    Perkiraan sampai ke panitia{" "}
                    <time dateTime={arrival.toISOString()}>
                      {scheduleDate.format(arrival)}
                    </time>
                  </>
                ) : (
                  "Perkiraan sampai ke panitia belum tersedia."
                )}
              </p>
            </Card>
          )}
          {pickupQr && (
            <Card className="bg-foreground text-card gap-4 border-transparent p-5 wrap-break-word">
              <div className="space-y-0.5">
                <p className="text-label opacity-80">Ambil di</p>
                <h2 className="text-h3">
                  {pickupLocation || "Lokasi pembagian"}
                </h2>
                {distributionDate && (
                  <p className="text-body-sm">
                    <time dateTime={distributionDate.toISOString()}>
                      {scheduleDate.format(distributionDate)}
                    </time>
                  </p>
                )}
              </div>
              <div className="bg-card text-foreground flex flex-col items-center gap-3 rounded-xl p-5">
                <div
                  role="img"
                  aria-label="QR pengambilan pesanan"
                  className="aspect-square w-full max-w-56 [&_svg]:size-full"
                  // SVG dibuat sendiri dari link internal, bukan dari isian pengguna.
                  dangerouslySetInnerHTML={{ __html: pickupQr }}
                />
                <p className="text-label text-foreground-secondary">
                  Tunjukkan ke panitia
                </p>
              </div>
            </Card>
          )}
          {!pickupQr &&
            (order.status === "READY_FOR_PICKUP" ||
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
        </div>
        <Card className="gap-3 p-4 lg:col-span-2 lg:row-start-1 lg:gap-5 lg:p-6">
          <h2 className="text-title lg:text-h5">Status</h2>
          <ol className="space-y-0 lg:flex">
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
                  className="flex min-h-9 gap-3 lg:flex-1 lg:flex-col lg:gap-2"
                >
                  <div className="flex w-5 shrink-0 flex-col items-center lg:w-full lg:flex-row lg:gap-2">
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
                      {rejected && <span className="text-xs font-bold">!</span>}
                    </span>
                    {index < timeline.length - 1 && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "w-px flex-1 lg:h-0.5 lg:w-auto lg:rounded-full",
                          completed ? "bg-foreground" : "bg-border",
                        )}
                      />
                    )}
                  </div>
                  <div className="pb-2 lg:pr-3 lg:pb-0">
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
                        {stageText && (
                          <span className="block">{stageText}</span>
                        )}
                        {arrival ? (
                          <>
                            Perkiraan sampai ke panitia{" "}
                            <time dateTime={arrival.toISOString()}>
                              {scheduleDate.format(arrival)}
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
        <OrderSummary
          className="lg:col-start-1 lg:row-start-2"
          title="Pesanan kamu"
          packages={Array.from(packages.values())}
          standalone={standalone}
          total={order.totalAmount}
        />
      </div>
    </div>
  );
}

/** Alamat app untuk link di QR: dari request (ikut host yang sedang dipakai), atau env. */
async function appOrigin() {
  const all = await headers();
  const host = all.get("x-forwarded-host") ?? all.get("host");
  if (host) return `${all.get("x-forwarded-proto") ?? "http"}://${host}`;
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    "http://localhost:3000"
  );
}
