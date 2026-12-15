"use client";

import { useState, type ReactNode } from "react";
import {
  CheckIcon,
  CircleAlertIcon,
  ClockIcon,
  CreditCardIcon,
  DownloadIcon,
  FileTextIcon,
} from "lucide-react";
import type { PortalVendorOrder } from "@prisma/client";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FileRow } from "@/components/file-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { progressOf } from "@/lib/production-progress";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";
import {
  displayDate,
  rupiah,
  stageEntry,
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
import { card } from "./styles";

const time = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});
const stamp = (value: string | Date) =>
  `${displayDate(value)}, ${time.format(new Date(value))}`;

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
  action,
}: {
  dueDate: string;
  index: number;
  delivered: boolean;
  history: History[];
  shippedAt: Date | null;
  /** Tombol "Lanjut ke {tahap berikutnya}" di bawah daftar tahap. */
  action?: ReactNode;
}) {
  const entered = [
    history.find(({ action }) => action === "DP dikonfirmasi") ??
      history.find(({ action }) => action === "Pesanan diterima"),
    ...stages.slice(1).map((stage) => stageEntry(history, stage)),
  ];
  return (
    <section className={cn(card, "grid gap-4")}>
      <h2 className="sr-only">Tahap produksi</h2>
      <ol className="grid">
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
              className="group relative flex min-w-0 items-start gap-3 pb-4 last:pb-0"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-2",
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
                    "absolute top-6 bottom-0 left-2.75 w-0.5",
                    done && (delivered || position + 1 <= index)
                      ? "bg-foreground"
                      : "bg-border",
                  )}
                />
              )}
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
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
                  <p className="text-muted-foreground text-label">{label}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {action}
    </section>
  );
}

/**
 * Bukti bayar dari PIC. Biasa: link kecil "Lihat bukti …". `inline`: gambarnya
 * tampil langsung dan bisa diketuk untuk diperbesar; PDF jadi baris file.
 */
function ProofPopup({
  href,
  title,
  inline = false,
}: {
  href: string;
  title: string;
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [notImage, setNotImage] = useState(false);
  if (inline && notImage)
    return (
      <FileRow
        name={`${title}.pdf`}
        size={null}
        actions={
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={
              <a href={href} aria-label={`Unduh ${title.toLowerCase()}`} />
            }
          >
            Unduh
          </Button>
        }
      />
    );
  return (
    <>
      {inline ? (
        <button
          type="button"
          aria-label={`Perbesar ${title.toLowerCase()}`}
          className="bg-muted focus-visible:ring-ring block h-44 w-full overflow-hidden rounded-lg border outline-none focus-visible:ring-4"
          onClick={() => setOpen(true)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- bukti privat dari API, bukan aset statis */}
          <img
            src={href}
            alt={title}
            onError={() => setNotImage(true)}
            className="size-full object-contain"
          />
        </button>
      ) : (
        <button
          type="button"
          className="text-primary text-label font-semibold hover:underline"
          onClick={() => setOpen(true)}
        >
          Lihat {title.toLowerCase()}
        </button>
      )}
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

/**
 * Pembayaran ringkas: satu baris berikon per pembayaran, dengan link bukti kecil.
 * Pembayaran yang perlu dikonfirmasi: buktinya tampil langsung dengan `confirm`
 * (tombol Belum/Sudah masuk) di bawahnya.
 */
function OrderPayments({
  order,
  confirming,
  confirm,
  rejectedAt,
}: {
  order: PortalVendorOrder;
  confirming: "dp" | "pelunasan" | null;
  confirm: ReactNode;
  /** Kapan vendor bilang pembayaran yang sedang ditunggu belum masuk. */
  rejectedAt: string | null;
}) {
  const resource = `/api/vendor/pesanan/${order.id}`;
  const delivered = order.state === "SHIPPED" || order.state === "DONE";
  const total = order.dpAmount + order.finalAmount;
  const percent = total > 0 ? Math.round((order.dpAmount / total) * 100) : 0;
  const rows = [
    {
      title:
        percent === 100 ? "Bayar penuh" : percent ? `DP ${percent}%` : "DP",
      amount: order.dpAmount,
      proof: order.dpProofKey,
      key: "dp",
      proofTitle: "Bukti DP",
      // DP sudah dikonfirmasi begitu pesanan masuk tahap produksi.
      confirmed: stageStates.includes(order.state) || order.state === "DONE",
    },
    {
      title: "Pelunasan",
      amount: order.finalAmount,
      proof: delivered ? order.finalProofKey : null,
      key: "pelunasan",
      proofTitle: "Bukti pelunasan",
      confirmed: order.state === "DONE",
    },
  ].filter((row) => row.amount > 0);
  const badge =
    confirming === "dp" ? (
      <Badge variant="warning">Konfirmasi DP</Badge>
    ) : confirming === "pelunasan" ? (
      <Badge variant="warning">Konfirmasi pelunasan</Badge>
    ) : rejectedAt ? (
      <Badge variant="outline">Menunggu bukti baru</Badge>
    ) : order.state === "DP" ? (
      <Badge variant="outline">Menunggu bukti DP</Badge>
    ) : order.state === "DONE" ? (
      <Badge variant="info">
        <CheckIcon />
        Lunas
      </Badge>
    ) : null;
  return (
    <section className={`${card} grid gap-3`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h6">Pembayaran</h2>
        {badge}
      </div>
      {rejectedAt && (
        <p className="text-body-sm text-muted-foreground">
          Kamu bilang belum masuk · {stamp(rejectedAt)}. Customer akan mengirim
          bukti baru.
        </p>
      )}
      <ul className="grid gap-3">
        {rows.map((row) => {
          const active = row.key === confirming;
          const Icon = active
            ? CreditCardIcon
            : row.confirmed
              ? CheckIcon
              : ClockIcon;
          return (
            <li
              key={row.key}
              className={cn(
                "grid gap-0.5",
                active && "gap-3 border-y py-3.5 first:border-t-0 first:pt-0",
              )}
            >
              <div className="text-body-sm flex items-center justify-between gap-3">
                <span
                  className={cn(
                    "flex min-w-0 items-center gap-2.5",
                    active && "font-bold",
                  )}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  {row.title}
                  <span className="sr-only">
                    {row.confirmed ? "sudah masuk" : "belum dikonfirmasi"}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0",
                    active && "text-title font-extrabold",
                  )}
                >
                  {rupiah(row.amount)}
                </span>
              </div>
              {row.proof &&
                (active ? (
                  <>
                    <ProofPopup
                      href={`${resource}/${row.key}`}
                      title={row.proofTitle}
                      inline
                    />
                    {confirm}
                  </>
                ) : (
                  <div className="pl-6.5">
                    <ProofPopup
                      href={`${resource}/${row.key}`}
                      title={row.proofTitle}
                    />
                  </div>
                ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Ukuran pakaian: S, M, XL, 2XL, XXS, All size, atau angka seperti 28/42. */
const SIZE = /^(x{0,3}[sml]|[2-5]xl|all ?size|\d{1,3})$/i;
const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];

/** Urutan ukuran: XS < S < M < L < XL < 2XL…, angka dari kecil; lainnya di akhir. */
function sizeRank(size: string) {
  const upper = size
    .toUpperCase()
    .replace(/^([2-5])XL$/, (_, n: string) => "X".repeat(Number(n)) + "L");
  const known = SIZE_ORDER.indexOf(upper);
  if (known >= 0) return known;
  if (upper === "XXXXL" || upper === "XXXXXL") return SIZE_ORDER.length;
  return /^\d+$/.test(size) ? 100 + Number(size) : 1000;
}

/**
 * Pisahkan ukuran dari bagian varian lain. Ukuran = bagian varian (dipisah "/")
 * yang di semua varian barang ini berbentuk ukuran, mis. "M" dari
 * "Katun / Baru / Hitam / Panjang / M". Tidak ketemu: bagian pertama.
 */
function sizeSplitter(variants: Item[]) {
  const parts = variants.map(({ variant }) =>
    variant.split("/").map((part) => part.trim()),
  );
  const width = Math.min(...parts.map((p) => p.length));
  const found = Array.from({ length: width }, (_, i) => i).findLast((i) =>
    parts.every((p) => SIZE.test(p[i])),
  );
  const at = found ?? 0;
  return (variant: string) => {
    const segments = variant.split("/").map((part) => part.trim());
    const [size] = segments.splice(at, 1);
    return { size: size || "—", rest: segments };
  };
}

/** Pasangan [ukuran, nilai] diurutkan menurut ukuran. */
const bySize = <T,>(entries: Iterable<[string, T]>) =>
  [...entries].sort(([a], [b]) => sizeRank(a) - sizeRank(b));

function SizeTable({ variants }: { variants: Item[] }) {
  const counts = new Map<string, Map<string, number>>();
  const labels = new Set<string>();
  const split = sizeSplitter(variants);
  for (const item of variants) {
    const { size, rest: details } = split(item.variant);
    const label = details.join(" / ").replace(/^lengan\s+/i, "");
    labels.add(label);
    const row = counts.get(size) ?? new Map<string, number>();
    row.set(label, (row.get(label) ?? 0) + item.qty);
    counts.set(size, row);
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
          {bySize(counts).map(([size, row]) => (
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

/** Jumlah per ukuran, mis. "L" dari "L / Lengan panjang" atau "Katun / L". */
function sizeTotals(variants: Item[]) {
  const sizes = new Map<string, number>();
  const split = sizeSplitter(variants);
  for (const { variant, qty } of variants) {
    const { size } = split(variant);
    sizes.set(size, (sizes.get(size) ?? 0) + qty);
  }
  return bySize(sizes);
}

/** Satu barang: nama, jumlah, dan jumlah per ukuran; rincian lain dibuka lewat link. */
function ProductRow({
  product,
}: {
  product: ReturnType<typeof groupItems>[number];
}) {
  const [open, setOpen] = useState(false);
  const details = product.variants.filter(({ variant }) =>
    variant.includes("/"),
  );
  const sleeves = details.some(({ variant }) => /lengan/i.test(variant));
  return (
    <div className="grid gap-2.5 border-t pt-3.5 first:border-t-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-h6">{product.name}</h3>
        <strong className="text-h5 shrink-0">{product.qty}</strong>
      </div>
      {product.hasVariants && (
        <ul className="flex flex-wrap gap-x-3.5 gap-y-2">
          {sizeTotals(product.variants).map(([size, qty]) => (
            <li key={size} className="flex items-center gap-1.5">
              <Badge variant="tag">{size}</Badge>
              <span className="text-body-sm font-bold">{qty}</span>
            </li>
          ))}
        </ul>
      )}
      {details.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="text-primary text-body-sm flex w-fit items-center gap-1.5 font-bold hover:underline"
          >
            <FileTextIcon className="size-4" />
            {open ? "Tutup" : "Lihat"} {sleeves ? "per lengan" : "rincian"}
          </button>
          {open && <SizeTable variants={product.variants} />}
        </>
      )}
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
  const delivered = order.state === "SHIPPED" || order.state === "DONE";
  const stageIndex =
    order.state === "DONE"
      ? stages.length - 1
      : stageStates.indexOf(order.state);
  // Setelah vendor bilang "belum masuk", tombolnya hilang sampai PIC mengirim bukti baru.
  const progress = progressOf(order);
  const payment =
    order.state === "DP" && progress.dp.status === "PENDING"
      ? "DP"
      : order.state === "SHIPPED" && progress.final.status === "PENDING"
        ? "Pelunasan"
        : null;
  const rejected =
    order.state === "DP" && progress.dp.status === "NOT_RECEIVED"
      ? progress.dp
      : order.state === "SHIPPED" && progress.final.status === "NOT_RECEIVED"
        ? progress.final
        : null;
  const [asking, setAsking] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  async function send(value: string, reason?: string) {
    const saved = await submit({
      action: value,
      expected: order.state,
      requestId: crypto.randomUUID(),
      reason,
    });
    // Hasil aksi lewat toast, sama dengan sisi PIC.
    if (saved)
      toast.add({
        title:
          value === "confirm"
            ? `${payment} dikonfirmasi`
            : value === "advance"
              ? `Tahap: ${next}`
              : value === "replacement"
                ? "Susulan ditandai dikirim"
                : "Alasan terkirim ke customer",
        type: "success",
      });
    // "Belum masuk" yang gagal: pesannya tampil di lembar alasan yang masih terbuka.
    else if (value !== "unreceived") toastSaveFailed(() => void send(value));
    return saved;
  }
  const action = (value: string) => void send(value);
  const download = `/api/vendor/pesanan/${order.id}/rincian`;
  // Maju tahap dari card tahap; QC adalah tahap terakhir yang dimajukan vendor.
  const next =
    stageIndex >= 0 && stageIndex < stages.length - 1 && !delivered
      ? stages[stageIndex + 1]
      : null;
  const confirm = payment && (
    <div className="grid grid-cols-2 gap-2.5">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => setAsking(true)}
      >
        Belum masuk
      </Button>
      <Button type="button" disabled={busy} onClick={() => action("confirm")}>
        Sudah masuk
      </Button>
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={`${payment} belum masuk?`}
        placeholder="Contoh: belum ada dana masuk atas nama customer"
        confirm="Kirim ke customer"
        busy={busy}
        message={message}
        onConfirm={(reason) => send("unreceived", reason)}
      />
    </div>
  );

  const shortageNotice = delivered && shortages.length > 0 && (
    <div className="bg-destructive-tint text-destructive grid gap-3 rounded-lg p-3.5">
      <div className="flex items-start gap-2.5">
        <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p className="text-body-sm font-bold">
          {shortages
            .map(
              (item) =>
                // "Tanpa varian" tidak perlu ditulis.
                `Kurang ${item.qty} ${item.name}${item.variant && item.variant !== "Tanpa varian" ? ` ${item.variant}` : ""}`,
            )
            .join(" · ")}
        </p>
      </div>
      {order.replacementSentAt ? (
        <p className="text-label">
          Susulan dikirim · {stamp(order.replacementSentAt)}
        </p>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => action("replacement")}
          className="bg-card w-full"
        >
          Tandai susulan dikirim
        </Button>
      )}
    </div>
  );
  const historyPanel = (
    <section className={`${card} grid gap-3`}>
      <h2 className="text-h6">Riwayat</h2>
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
  // Desain tidak ditampilkan lagi setelah barang dikirim.
  const designPanel = files.length > 0 && !delivered && (
    <section className={`${card} grid gap-3`}>
      <h2 className="text-h6">Desain</h2>
      <DesignFiles files={files} previews />
    </section>
  );
  const producing = order.state !== "DP" && !delivered;
  const payments = (
    <OrderPayments
      order={order}
      confirming={
        payment === "DP" ? "dp" : payment === "Pelunasan" ? "pelunasan" : null
      }
      confirm={confirm}
      rejectedAt={rejected?.at ?? null}
    />
  );
  // Maju tahap tidak bisa dibatalkan, jadi dikonfirmasi dulu.
  const advance = next && (
    <ConfirmDialog
      open={advancing}
      onOpenChange={setAdvancing}
      title={`Lanjut ke ${next}?`}
      description={
        // Dibayar penuh di depan: tidak ada pelunasan yang diminta.
        next === "Dikirim" && order.finalAmount > 0
          ? "Customer akan diminta melunasi pembayaran. Tahap tidak bisa dibatalkan."
          : undefined
      }
      confirmLabel="Lanjut"
      tone="default"
      pending={busy}
      onConfirm={async () => {
        // Gagal pun ditutup: toast gagal simpan sudah punya "Coba lagi".
        await send("advance");
        setAdvancing(false);
      }}
    />
  );
  const timeline = order.state !== "DP" && (
    <ProductionTimeline
      dueDate={order.dueDate}
      index={stageIndex}
      delivered={delivered}
      history={history}
      shippedAt={order.shippedAt}
      action={
        next && (
          <>
            <Button
              type="button"
              size="lg"
              disabled={busy}
              onClick={() => setAdvancing(true)}
            >
              Lanjut ke {next}
            </Button>
            {advance}
          </>
        )
      }
    />
  );
  // Pembayaran di atas kalau ada yang perlu dikonfirmasi, ada kekurangan, atau lunas.
  const paymentsFirst =
    Boolean(payment) || Boolean(shortageNotice) || order.state === "DONE";
  const main = [
    shortageNotice && { key: "shortage", node: shortageNotice },
    ...(paymentsFirst
      ? [
          { key: "payments", node: payments },
          timeline && { key: "timeline", node: timeline },
        ]
      : [
          timeline && { key: "timeline", node: timeline },
          { key: "payments", node: payments },
        ]),
  ].filter((entry) => !!entry);
  // HP: kartu Barang setelah kartu pertama selama produksi, selain itu di bawahnya.
  const productsAfter = producing ? 1 : main.length;

  return (
    <>
      <VendorHeading
        title={order.title}
        back={{ href: "/vendor/pesanan", label: "Pesanan", desktopOnly: true }}
      >
        <div className="text-foreground-secondary text-label flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Badge variant={order.state === "DP" ? "warning" : "default"}>
            {stateLabel(order.state)}
          </Badge>
          <p>
            Kirim sebelum {displayDate(order.dueDate)} · {order.requester}
          </p>
        </div>
      </VendorHeading>
      <div className="flex min-w-0 flex-col gap-3.5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
        {/* Desktop: dua kolom. HP: satu kolom, urutannya lewat `order`. */}
        <div className="flex min-w-0 flex-col gap-3.5 max-lg:contents lg:gap-5">
          {main.map(({ key, node }, position) => (
            <div
              key={key}
              className={cn(
                "min-w-0",
                position < productsAfter ? "max-lg:order-1" : "max-lg:order-3",
              )}
            >
              {node}
            </div>
          ))}
          <details className="min-w-0 max-lg:order-5">
            <summary className="text-primary text-body-sm flex w-fit cursor-pointer list-none items-center gap-1.5 font-bold hover:underline [&::-webkit-details-marker]:hidden">
              <ClockIcon className="size-4" />
              Riwayat
            </summary>
            <div className="mt-3">{historyPanel}</div>
          </details>
        </div>
        <div className="flex min-w-0 flex-col gap-3.5 max-lg:contents lg:gap-5">
          <section className={cn(card, "grid gap-3.5 max-lg:order-2")}>
            <h2 className="sr-only">Barang</h2>
            <div className="grid gap-3.5">
              {products.map((product) => (
                <ProductRow key={product.name} product={product} />
              ))}
            </div>
            {producing && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<a href={download} />}
                className="justify-self-start"
              >
                <DownloadIcon /> Download rincian ukuran
              </Button>
            )}
          </section>
          {designPanel && (
            <div className="min-w-0 max-lg:order-4">{designPanel}</div>
          )}
        </div>
      </div>
    </>
  );
}
