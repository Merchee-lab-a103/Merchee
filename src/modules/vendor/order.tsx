"use client";

import { useState } from "react";
import { CheckIcon, ChevronDownIcon, DownloadIcon } from "lucide-react";
import type { PortalVendorOrder } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  displayDate,
  rupiah,
  stages,
  stageStates,
  stateLabel,
  type History,
  type Item,
} from "./model";
import {
  DesignFiles,
  ReasonDialog,
  useVendorMutation,
  VendorHeading,
  type DesignFile,
} from "./portal-ui";
import { card, mobileActions } from "./styles";

const time = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});
const stamp = (value: string | Date) =>
  `${displayDate(value)}, ${time.format(new Date(value))}`;

const nextActions: Record<string, string> = {
  RECEIVED: "Mulai siapkan bahan →",
  MATERIALS: "Bahan siap, lanjut  Produksi →",
  SEWING: "Produksi selesai, lanjut QC →",
  QC: "QC lolos, tandai Dikirim →",
};

function groupItems(items: Item[]) {
  const products = new Map<string, Item[]>();
  for (const item of items) {
    const variants = products.get(item.name) ?? [];
    variants.push(item);
    products.set(item.name, variants);
  }
  return [...products].map(([name, variants]) => ({
    name,
    variants,
    qty: variants.reduce((sum, row) => sum + row.qty, 0),
    // Barang tanpa varian disimpan dengan label "Tanpa varian": tidak perlu tabel.
    hasVariants: variants.some(
      ({ variant }) => variant && variant !== "Tanpa varian",
    ),
  }));
}

function ProductionTimeline({
  dueDate,
  index,
  delivered,
  history,
  shippedAt,
  compact,
}: {
  dueDate: string;
  index: number;
  delivered: boolean;
  history: History[];
  shippedAt: Date | null;
  compact: boolean;
}) {
  const entered = [
    history.find(({ action }) => action === "DP dikonfirmasi") ??
      history.find(({ action }) => action === "Pesanan diterima"),
    ...stages
      .slice(1)
      .map((stage) => history.find(({ action }) => action === stage)),
  ];
  return (
    <section className={card}>
      <h2 className="sr-only">Tahap produksi</h2>
      <ol className="grid md:grid-cols-5 md:gap-3">
        {stages.map((stage, position) => {
          const done = delivered || position < index;
          const current = !delivered && position === index;
          const recordedAt =
            entered[position]?.at ?? (position === 4 ? shippedAt : null);
          const label = recordedAt
            ? `${current && position > 0 ? "sejak " : ""}${displayDate(recordedAt)}`
            : position === 4 && !done
              ? `paling lambat ${displayDate(dueDate)}`
              : "";
          return (
            <li
              key={stage}
              aria-current={current ? "step" : undefined}
              className="group relative flex min-w-0 items-start gap-3 pb-3.5 last:pb-0 md:flex-col md:gap-2 md:pb-0"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-2 md:size-6.5",
                  done
                    ? "border-foreground bg-foreground text-card"
                    : current
                      ? "border-primary bg-primary"
                      : "border-input bg-card",
                )}
              >
                {done && <CheckIcon className="size-3.5" />}
              </span>
              {position < stages.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-7 bottom-1 left-2.75 w-0.5 md:top-3 md:right-0 md:bottom-auto md:left-8.5 md:h-0.5 md:w-auto",
                    done && (delivered || position + 1 <= index)
                      ? "bg-foreground"
                      : "bg-border",
                  )}
                />
              )}
              <div
                className={cn(
                  "min-w-0 flex-1 md:block",
                  compact &&
                    "flex flex-wrap items-baseline justify-between gap-x-2",
                )}
              >
                <strong
                  className={cn(
                    "text-body-sm",
                    current
                      ? "text-primary"
                      : !done && "text-foreground-secondary font-semibold",
                  )}
                >
                  {stage}
                </strong>
                {label && (
                  <p className="text-muted-foreground text-label md:mt-0.5">
                    {label}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** "Lihat bukti …" dibuka sebagai pop-up; bukti PDF tidak bisa dipratinjau, jadi diunduh. */
function ProofPopup({ href, title }: { href: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [notImage, setNotImage] = useState(false);
  return (
    <>
      <button
        type="button"
        className="text-primary text-body-sm font-bold hover:underline"
        onClick={() => setOpen(true)}
      >
        Lihat {title.toLowerCase()}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-140">
          <DialogTitle className="text-h5 pr-12">{title}</DialogTitle>
          {notImage ? (
            <p className="text-body-sm text-foreground-secondary">
              Bukti ini berupa PDF dan tidak bisa ditampilkan di sini.
            </p>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- bukti privat dari API, bukan aset statis
            <img
              src={href}
              alt={title}
              onError={() => setNotImage(true)}
              className="bg-muted max-h-[70dvh] w-full rounded-lg object-contain"
            />
          )}
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={href} />}
          >
            <DownloadIcon />
            Unduh bukti
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

function OrderPayments({
  order,
  history,
}: {
  order: PortalVendorOrder;
  history: History[];
}) {
  const resource = `/api/vendor/pesanan/${order.id}`;
  const delivered = order.state === "SHIPPED" || order.state === "DONE";
  const dpConfirmed =
    stageStates.includes(order.state) || order.state === "DONE";
  const total = order.dpAmount + order.finalAmount;
  const percent = total > 0 ? Math.round((order.dpAmount / total) * 100) : 0;
  const rows = [
    {
      title: percent ? `DP ${percent}%` : "DP",
      amount: order.dpAmount,
      proof: order.dpProofKey,
      key: "dp",
      confirmed: dpConfirmed,
      confirmedAt: history.find(({ action }) => action === "DP dikonfirmasi")
        ?.at,
      pending: Boolean(order.dpProofKey),
      hint: "Menunggu bukti DP dari PIC",
    },
    {
      title: "Pelunasan",
      amount: order.finalAmount,
      proof: delivered ? order.finalProofKey : null,
      key: "pelunasan",
      confirmed: order.state === "DONE",
      confirmedAt: history.find(
        ({ action }) => action === "Pelunasan dikonfirmasi",
      )?.at,
      pending: delivered && Boolean(order.finalProofKey),
      hint: "Setelah barang diterima",
    },
  ];
  return (
    <section className={`${card} grid gap-3`}>
      <h2 className="text-h6">Pembayaran</h2>
      <dl className="divide-y">
        {rows.map((row) => {
          const status = !row.amount
            ? "Tidak diperlukan"
            : row.confirmed
              ? "Masuk"
              : row.pending
                ? "Perlu konfirmasi"
                : "Belum";
          const note =
            row.amount === 0
              ? null
              : row.confirmedAt
                ? `Dikonfirmasi ${stamp(row.confirmedAt)}`
                : row.pending
                  ? "Bukti sudah terlampir"
                  : !row.confirmed
                    ? row.hint
                    : null;
          return (
            <div
              key={row.key}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 py-3 first:pt-0 last:pb-0"
            >
              <dt className="text-body-sm text-foreground-secondary col-start-1 row-start-1 md:font-bold">
                {row.title}
              </dt>
              <dd className="text-title col-start-1 row-start-2 md:col-start-2 md:row-start-1 md:text-right">
                {rupiah(row.amount)}
              </dd>
              <dd className="col-start-2 row-span-2 row-start-1 self-center justify-self-end md:hidden">
                <Badge
                  variant={
                    !row.amount
                      ? "outline"
                      : row.confirmed
                        ? "info"
                        : row.pending
                          ? "warning"
                          : "outline"
                  }
                >
                  {row.amount > 0 && row.confirmed && <CheckIcon />}
                  {status}
                </Badge>
              </dd>
              <dd className="text-muted-foreground text-label col-span-2 hidden md:block">
                {row.confirmed ? (
                  <span className="text-accent-foreground">
                    ✓ {status}
                    {note && ` · ${note}`}
                  </span>
                ) : row.pending && row.amount > 0 ? (
                  <span className="text-warning">
                    {status}
                    {note && ` · ${note}`}
                  </span>
                ) : (
                  (note ?? status)
                )}
              </dd>
              {note && (
                <dd className="text-muted-foreground text-label col-span-2 md:hidden">
                  {note}
                </dd>
              )}
              {row.proof && (
                <dd className="col-span-2">
                  <ProofPopup
                    href={`${resource}/${row.key}`}
                    title={`Bukti ${row.title.startsWith("DP") ? "DP" : "pelunasan"}`}
                  />
                </dd>
              )}
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function SizeTable({ variants }: { variants: Item[] }) {
  const counts = new Map<string, Map<string, number>>();
  const labels = new Set<string>();
  for (const item of variants) {
    const [size, ...details] = item.variant
      .split("/")
      .map((part) => part.trim());
    const label = details.join(" / ").replace(/^lengan\s+/i, "");
    labels.add(label);
    const row = counts.get(size || "—") ?? new Map<string, number>();
    row.set(label, (row.get(label) ?? 0) + item.qty);
    counts.set(size || "—", row);
  }
  const columns = [...labels];
  const withOptions = columns.some(Boolean);
  const total = (row: Map<string, number>) =>
    [...row.values()].reduce((sum, qty) => sum + qty, 0);
  return (
    <div className="overflow-x-auto rounded-md border md:rounded-none md:border-0">
      <table className="text-body-sm w-full text-right">
        <thead className="bg-muted text-foreground-secondary text-[11px] tracking-wide uppercase md:bg-transparent">
          <tr>
            <th scope="col" className="px-2.5 py-2 text-left">
              {withOptions ? "Ukuran" : "Varian"}
            </th>
            {withOptions &&
              columns.map((name) => (
                <th scope="col" key={name} className="px-2.5 py-2">
                  {name || "Lainnya"}
                </th>
              ))}
            <th scope="col" className="px-2.5 py-2">
              Jumlah
            </th>
          </tr>
        </thead>
        <tbody>
          {[...counts].map(([size, row]) => (
            <tr key={size} className="border-t">
              <th scope="row" className="px-2.5 py-2 text-left font-bold">
                {size}
              </th>
              {withOptions &&
                columns.map((label) => (
                  <td key={label} className="px-2.5 py-2">
                    {row.get(label) ?? 0}
                  </td>
                ))}
              <td className="px-2.5 py-2 font-extrabold">{total(row)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-muted border-t font-extrabold md:bg-transparent">
          <tr>
            <th scope="row" className="px-2.5 py-2 text-left">
              Total
            </th>
            {withOptions &&
              columns.map((label) => (
                <td key={label} className="px-2.5 py-2">
                  {[...counts.values()].reduce(
                    (sum, row) => sum + (row.get(label) ?? 0),
                    0,
                  )}
                </td>
              ))}
            <td className="px-2.5 py-2">
              {variants.reduce((sum, item) => sum + item.qty, 0)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function OrderDetail({
  order,
  files,
}: {
  order: PortalVendorOrder;
  files: DesignFile[];
}) {
  const { submit, busy, message } = useVendorMutation(`pesanan/${order.id}`);
  const items = order.items as unknown as Item[];
  const history = order.history as unknown as History[];
  const shortages = order.shortages as unknown as Item[];
  const products = groupItems(items);
  const incoming = order.state === "NEW";
  const sewing = order.state === "SEWING";
  const delivered = order.state === "SHIPPED" || order.state === "DONE";
  const stageIndex =
    order.state === "DONE"
      ? stages.length - 1
      : stageStates.indexOf(order.state);
  const payment =
    order.state === "DP" && order.dpProofKey
      ? "DP"
      : order.state === "SHIPPED" &&
          order.finalAmount > 0 &&
          order.finalProofKey
        ? "Pelunasan"
        : null;
  const [asking, setAsking] = useState(false);
  const send = (value: string, reason?: string) =>
    submit({
      action: value,
      expected: order.state,
      requestId: crypto.randomUUID(),
      reason,
    });
  const action = (value: string) => void send(value);
  const download = `/api/vendor/pesanan/${order.id}/rincian`;
  const primary = incoming
    ? "Terima pesanan"
    : payment
      ? `${payment} sudah masuk`
      : nextActions[order.state];
  const secondary = incoming
    ? "Tolak"
    : payment
      ? `${payment} belum masuk`
      : null;

  const shortageNotice = delivered && shortages.length > 0 && (
    <div className="bg-destructive-tint text-destructive rounded-lg p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm font-bold">
          {shortages
            .map(
              (item) =>
                // "Tanpa varian" tidak perlu ditulis.
                `Kurang ${item.qty} ${item.name}${item.variant && item.variant !== "Tanpa varian" ? ` ${item.variant}` : ""}`,
            )
            .join(" · ")}
        </p>
        {order.replacementSentAt ? (
          <p className="text-label">
            Susulan dikirim · {stamp(order.replacementSentAt)}
          </p>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => action("replacement")}
          >
            Tandai susulan dikirim
          </Button>
        )}
      </div>
    </div>
  );
  const historyPanel = (
    <section className={`${card} grid gap-3`}>
      <h2 className="text-h6">Riwayat</h2>
      {shortageNotice && (
        <div className="hidden md:block">{shortageNotice}</div>
      )}
      <ul className="text-body-sm divide-y">
        {[...history].reverse().map((entry, position) => (
          <li
            key={entry.requestId || position}
            className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
          >
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">{entry.action}</span>
              {entry.note && (
                <span className="text-foreground-secondary wrap-break-word">
                  {entry.note}
                </span>
              )}
            </span>
            <time
              dateTime={entry.at}
              className="text-muted-foreground shrink-0"
            >
              {stamp(entry.at)}
            </time>
          </li>
        ))}
        {history.length === 0 && (
          <li className="text-muted-foreground">Belum ada aktivitas.</li>
        )}
      </ul>
    </section>
  );
  const designPanel = files.length > 0 && (
    <section className={`${card} grid gap-3`}>
      <h2 className="text-h6">Desain</h2>
      <DesignFiles files={files} previews />
    </section>
  );
  const actionRow = primary && (
    <div className={mobileActions}>
      {stageIndex >= 0 && !delivered && (
        <Button
          variant="outline"
          nativeButton={false}
          render={<a href={download} />}
          className="hidden md:inline-flex"
        >
          Download rincian ukuran
        </Button>
      )}
      <Button
        type="button"
        className="max-md:whitespace-normal md:order-last"
        disabled={busy}
        onClick={() =>
          action(incoming ? "accept" : payment ? "confirm" : "advance")
        }
      >
        {primary}
      </Button>
      {secondary && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          className={cn(
            incoming && "max-md:border-destructive/40 max-md:text-destructive",
          )}
          onClick={() => setAsking(true)}
        >
          {secondary}
        </Button>
      )}
      {secondary && (
        <ReasonDialog
          open={asking}
          onOpenChange={setAsking}
          title={incoming ? "Tolak pesanan ini?" : `${payment} belum masuk?`}
          description={
            incoming
              ? "Alasanmu akan dilihat PIC supaya bisa mencari jalan keluarnya."
              : "Alasanmu akan dilihat PIC supaya bisa mengecek ulang transfernya."
          }
          placeholder={
            incoming
              ? "Contoh: kapasitas penuh sampai akhir bulan"
              : "Contoh: belum ada dana masuk atas nama PIC"
          }
          confirm={incoming ? "Tolak pesanan" : "Kirim ke PIC"}
          busy={busy}
          message={message}
          onConfirm={(reason) =>
            send(incoming ? "reject" : "unreceived", reason)
          }
        />
      )}
    </div>
  );
  return (
    <>
      <VendorHeading
        title={order.title}
        back={{ href: "/vendor/pesanan", label: "Pesanan", desktopOnly: true }}
        actions={actionRow}
      >
        <div className="text-foreground-secondary text-label flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Badge
            variant={
              incoming || order.state === "DP"
                ? "warning"
                : order.state === "REJECTED"
                  ? "destructive"
                  : "default"
            }
          >
            {stateLabel(order.state)}
          </Badge>
          <p>
            Kirim sebelum {displayDate(order.dueDate)} · {order.requester}
          </p>
        </div>
      </VendorHeading>
      <p role="status" className="text-body-sm empty:hidden">
        {message}
      </p>
      {shortageNotice && <div className="md:hidden">{shortageNotice}</div>}
      {incoming ? (
        <section
          className={`${card} border-primary flex flex-wrap items-center justify-between gap-3 border-2`}
        >
          <div>
            <h2 className="sr-only">Tahap produksi</h2>
            <h3 className="text-h5">Pesanan menunggu konfirmasi</h3>
            <p className="text-label text-muted-foreground">
              Pesanan dari {order.requester}
            </p>
          </div>
          <dl className="flex flex-wrap gap-4">
            {products.map((product) => (
              <div key={product.name}>
                <dt className="text-foreground-secondary text-label">
                  {product.name}
                </dt>
                <dd className="text-title">{product.qty} pcs</dd>
              </div>
            ))}
            <div>
              <dt className="text-accent-foreground text-label">Total</dt>
              <dd className="text-accent-foreground text-title-lg">
                {rupiah(order.dpAmount + order.finalAmount)}
              </dd>
            </div>
          </dl>
        </section>
      ) : (
        order.state !== "REJECTED" && (
          <ProductionTimeline
            dueDate={order.dueDate}
            index={stageIndex}
            delivered={delivered}
            history={history}
            shippedAt={order.shippedAt}
            compact={sewing}
          />
        )
      )}
      {sewing ? (
        <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-5">
          <div className="max-md:bg-card max-md:shadow-card grid min-w-0 gap-3.5 max-md:rounded-xl max-md:border max-md:p-4">
            {products.map((product, index) => {
              const detailed =
                product.hasVariants &&
                (index === 0 ||
                  product.variants.some(({ variant }) =>
                    variant.includes("/"),
                  ));
              return (
                <section
                  key={product.name}
                  className="md:bg-card md:shadow-card grid gap-3 first:border-t-0 max-md:border-t max-md:pt-3 max-md:first:pt-0 md:rounded-xl md:border md:p-6 md:first:border-t"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      aria-hidden="true"
                      className="bg-ring size-10 shrink-0 rounded-md md:hidden"
                    />
                    <div className="min-w-0 grow">
                      <h2 className="text-h6 md:text-h5">{product.name}</h2>
                      {!detailed && product.hasVariants && (
                        <p className="text-muted-foreground text-label">
                          {product.variants
                            .filter(({ variant }) => variant)
                            .map(({ variant, qty }) => `${variant} ${qty}`)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <span className="text-label">
                      <strong
                        className={cn(
                          "text-h5 md:text-h1",
                          detailed && "text-accent-foreground",
                        )}
                      >
                        {product.qty}
                      </strong>{" "}
                      pcs
                    </span>
                  </div>
                  {detailed && <SizeTable variants={product.variants} />}
                </section>
              );
            })}
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href={download} />}
              className="md:hidden"
            >
              <DownloadIcon /> Download rincian ukuran
            </Button>
          </div>
          <div className="grid min-w-0 gap-3.5">
            <OrderPayments order={order} history={history} />
            {designPanel}
          </div>
          <details className="min-w-0 self-start md:col-span-2">
            <summary className="text-body-sm text-foreground-secondary cursor-pointer font-bold">
              Riwayat
            </summary>
            <div className="mt-2">{historyPanel}</div>
          </details>
        </div>
      ) : (
        <>
          <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-2 lg:gap-5">
            <OrderPayments order={order} history={history} />
            {historyPanel}
          </div>
          <details className={card}>
            <summary className="text-body-sm cursor-pointer font-bold">
              Rincian barang dan desain{" "}
              <ChevronDownIcon className="inline size-4" />
            </summary>
            <div className="mt-3 grid gap-3">
              {products.map((product) =>
                product.hasVariants ? (
                  <div key={product.name}>
                    <h3 className="text-title mb-2">{product.name}</h3>
                    <SizeTable variants={product.variants} />
                  </div>
                ) : (
                  // Tanpa varian: cukup nama dan jumlah, seperti kartu barang di tahap Produksi.
                  <div
                    key={product.name}
                    className="flex items-baseline justify-between gap-3 border-b pb-3"
                  >
                    <h3 className="text-title">{product.name}</h3>
                    <span className="text-label shrink-0">
                      <strong className="text-h6">{product.qty}</strong> pcs
                    </span>
                  </div>
                ),
              )}
              <DesignFiles files={files} />
              <Button
                variant="outline"
                nativeButton={false}
                render={<a href={download} />}
                className="justify-self-start"
              >
                <DownloadIcon /> Download rincian ukuran
              </Button>
            </div>
          </details>
        </>
      )}
    </>
  );
}
