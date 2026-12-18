"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckIcon, FileTextIcon, SearchIcon, StarIcon } from "lucide-react";

import { DateField } from "@/components/date-field";
import { ReasonTip } from "@/components/help-tip";
import { LoadError } from "@/components/load-failed";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  getVendorDirectory,
  requestVendorQuote,
  selectVendorQuote,
} from "@/lib/api/endpoints";
import type { VendorDirectory } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { rupiah, shortDate, toLocalInput } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";
import {
  defaultItem,
  directoryRows,
  itemNames,
  shiftDate,
  tierNote,
  type Unmet,
  type VendorRow,
  type VendorSort,
} from "@/lib/vendor-directory";
import { jakartaDay } from "@/modules/vendor/model";

import { InviteSheet, ReviewsSheet } from "./vendor-sheets";

const SORTS: { key: VendorSort; label: string; short: string }[] = [
  { key: "cheapest", label: "Termurah", short: "Termurah" },
  { key: "fastest", label: "Tercepat", short: "Tercepat" },
  { key: "rating", label: "Rating tertinggi", short: "Rating" },
];

/** Kolom tabel desktop. Di HP tiap vendor jadi kartu. */
const COLUMNS =
  "md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_10.5rem_6rem_6.5rem_10.5rem] md:items-center md:gap-4";
/** Dibuka dari sidebar (tanpa PO): tanpa kolom aksi, jadi tabel penuh sampai kanan. */
const COLUMNS_BROWSE =
  "md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_10.5rem_6rem_6.5rem] md:items-center md:gap-4";

/** Barang PO diisi sendiri dari 4 hari sebelum pembagian (WBS). */
const DAYS_BEFORE_DISTRIBUTION = 4;

export function VendorDirectoryPage() {
  const params = useSearchParams();
  const poId = params.get("po");
  const productId = params.get("barang");
  const key = `vendor-directory:${poId}:${productId}`;
  const { data, error, reload } = useApi(key, () =>
    getVendorDirectory(poId, productId),
  );
  if (error)
    return (
      <LoadError error={error} title="Vendor gagal dimuat" onRetry={reload} />
    );
  if (!data) return <DirectorySkeleton />;
  // Dari Rekap (vendor menolak): jumlah pesanan sudah pasti, jadi langsung terisi.
  const ordered = Number(params.get("jumlah")) || null;
  return <Directory key={key} data={data} reload={reload} ordered={ordered} />;
}

export function DirectorySkeleton() {
  return (
    <div className="flex flex-col gap-3.5 md:gap-5.5">
      <Skeleton className="h-9 w-56 rounded-[10px] md:h-11" />
      <Skeleton className="h-12 w-full rounded-full" />
      <Skeleton className="h-10 w-full rounded-full md:w-115" />
      <div className="flex flex-col gap-2.5">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-44 rounded-xl md:h-20" />
        ))}
      </div>
    </div>
  );
}

function Directory({
  data,
  reload,
  ordered,
}: {
  data: VendorDirectory;
  reload: () => void;
  ordered: number | null;
}) {
  const { context, vendors } = data;
  const names = itemNames(vendors);
  const today = jakartaDay();
  const [item, setItem] = useState(() =>
    defaultItem(names, context?.productName ?? null),
  );
  const [query, setQuery] = useState("");
  // Belum ada pesanan selama PO draf, jadi jumlah diisi perkiraan oleh PIC.
  const [quantity, setQuantity] = useState<number | null>(ordered);
  const [before, setBefore] = useState(() =>
    context?.distributionDate
      ? shiftDate(
          toLocalInput(context.distributionDate, false),
          -DAYS_BEFORE_DISTRIBUTION,
        )
      : "",
  );
  const [sort, setSort] = useState<VendorSort>("cheapest");
  const [busy, setBusy] = useState<string | null>(null);
  const [reviewsOf, setReviewsOf] = useState<VendorRow | null>(null);
  const [inviting, setInviting] = useState(false);

  const rows = directoryRows(vendors, {
    item,
    quantity,
    before: before || null,
    query,
    sort,
    today,
  });
  // Vendor per barang hanya bisa diganti selama PO draf, sama dengan langkah Vendor,
  // atau setelah ditutup kalau vendor lamanya menolak (kembali ke Rekap).
  const rejected = Boolean(context?.vendorRejected);
  const editable = context?.poStatus === "DRAFT" || rejected;
  const canRequest = Boolean(quantity && before > today);
  const columns = context ? COLUMNS : COLUMNS_BROWSE;
  const back =
    context && `/dashboard/po/${context.poId}/${rejected ? "rekap" : "vendor"}`;

  async function run(
    row: VendorRow,
    action: (poId: string, productId: string) => Promise<unknown>,
    success: string,
  ) {
    if (!context || busy) return;
    setBusy(row.id);
    try {
      await action(context.poId, context.productId);
      toast.add({ title: success, type: "success" });
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.status < 500)
        toast.add({ title: e.message, type: "error" });
      else toastSaveFailed(() => void run(row, action, success));
    } finally {
      setBusy(null);
    }
  }

  function action(row: VendorRow, mobile = false) {
    if (row.selected)
      return (
        <span
          className={cn(
            "bg-accent text-accent-foreground text-body-sm inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-4 font-bold",
            mobile && "h-12 w-fit",
          )}
        >
          <CheckIcon className="size-4" strokeWidth={3} />
          Dipilih
        </span>
      );
    if (!editable) return null;
    const state = row.request?.state;
    if (state === "OPEN" || state === "REJECTED")
      return (
        <span className="text-body-sm text-muted-foreground flex max-w-60 flex-col">
          {state === "OPEN" ? "Menunggu penawaran" : "Penawaran ditolak"}
          {state === "REJECTED" && row.request?.rejectReason && (
            <span
              title={row.request.rejectReason}
              className="text-label line-clamp-2 wrap-break-word"
            >
              Alasan: {row.request.rejectReason}
            </span>
          )}
        </span>
      );
    const size = mobile ? "default" : "sm";
    const reason = unmetReason(row);
    if (state === "SENT")
      return withReason(
        reason,
        <Button
          size={size}
          disabled={busy !== null || Boolean(reason)}
          onClick={() =>
            void run(
              row,
              (poId, productId) =>
                selectVendorQuote(poId, productId, row.request!.id),
              `${row.name} dipilih untuk ${context!.productName}.`,
            )
          }
          className="w-fit"
        >
          {busy === row.id ? "Memilih…" : "Pilih vendor"}
        </Button>,
      );
    return withReason(
      reason ??
        (canRequest
          ? null
          : "Isi jumlah dan tanggal sampai untuk minta penawaran."),
      <Button
        size={size}
        variant={mobile ? "default" : "outline"}
        disabled={busy !== null || !canRequest || Boolean(reason)}
        onClick={() =>
          void run(
            row,
            (poId, productId) =>
              requestVendorQuote(poId, productId, {
                vendorId: row.id,
                quantity: quantity!,
                dueDate: before,
                item,
              }),
            `Permintaan penawaran terkirim ke ${row.name}.`,
          )
        }
        className={cn("w-fit", !mobile && "text-accent-foreground")}
      >
        {busy === row.id ? "Mengirim…" : "Minta penawaran"}
      </Button>,
    );
  }

  /** Alasan vendor tidak bisa dipilih atau dimintai penawaran. */
  function unmetReason(row: VendorRow) {
    if (!row.unmet.length) return null;
    const reasons = {
      minimum: `Minimal order ${row.minimum} pcs.`,
      capacity: `Kapasitas vendor hanya ${row.capacity} pcs, kurang dari ${quantity} pcs.`,
      date: `Baru bisa sampai ${shortDate(row.arrival)}.`,
    };
    return row.unmet.map((key) => reasons[key]).join(" ");
  }

  function rating(row: VendorRow, stacked = false) {
    if (!row.reviewCount)
      return (
        <span className="text-label text-muted-foreground">
          Belum ada ulasan
        </span>
      );
    const reviews = (
      <button
        type="button"
        onClick={() => setReviewsOf(row)}
        className={cn(
          "text-label hover:underline",
          stacked ? "text-foreground-secondary" : "text-primary font-bold",
        )}
      >
        {row.reviewCount} ulasan
      </button>
    );
    const score = (
      <span className="text-body flex items-center gap-1 font-extrabold">
        <StarIcon className="fill-rating text-rating size-4" />
        {row.rating!.toLocaleString("id-ID", { minimumFractionDigits: 1 })}
      </span>
    );
    return (
      <span
        className={cn(
          "flex gap-1.5",
          stacked ? "flex-col items-end gap-0" : "items-center",
        )}
      >
        {score}
        {reviews}
      </span>
    );
  }

  const note = (row: VendorRow) =>
    row.quoted
      ? tierNote(row.tiers, quantity, rupiah)
      : "Harga mulai, sebelum penawaran";

  return (
    <div className="flex flex-col gap-3.5 pb-6 md:gap-5.5">
      <header className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          {context && (
            <>
              <Link
                href={back!}
                className="text-body-sm text-primary font-bold hover:underline md:hidden"
              >
                ← {context.poTitle}
              </Link>
              <p className="text-label text-foreground-secondary hidden font-semibold md:block">
                {context.poTitle} / {rejected ? "Rekap" : "Vendor"}
              </p>
            </>
          )}
          <h1 className="text-h1-mobile md:text-page">Cari vendor</h1>
          {context && (
            <p className="text-body text-foreground-secondary">
              Untuk barang{" "}
              <b className="text-foreground">{context.productName}</b>
            </p>
          )}
        </div>
        {context && (
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href={back!} />}
            className="hidden md:inline-flex"
          >
            ← Kembali ke PO
          </Button>
        )}
      </header>

      {/* Dibuka dari sidebar: halaman ini hanya untuk melihat-lihat. */}
      {!context && (
        <Card
          size="sm"
          className="gap-3 px-4 md:flex-row md:items-center md:gap-4 md:px-5"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3 md:items-center">
            <span className="bg-accent text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
              <FileTextIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-body font-extrabold">
                Halaman Direktori Vendor
              </p>
              <p className="text-body-sm text-foreground-secondary min-w-0">
                Di sini kamu bisa lihat-lihat vendor dulu. Untuk minta
                penawaran, pilih <b className="text-foreground">Cari vendor</b>{" "}
                di halaman atur po.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="md"
            nativeButton={false}
            render={<Link href="/dashboard" />}
            className="shrink-0"
          >
            Buka PO saya
          </Button>
        </Card>
      )}

      {rejected && (
        <p className="bg-warning-tint text-warning text-body-sm rounded-xl p-4 font-bold">
          Vendor sebelumnya menolak pesanan barang ini. Pilih vendor lain, lalu
          kirim ulang pesanannya dari halaman Rekap.
        </p>
      )}

      <InputGroup className="h-12 rounded-full md:h-14">
        <InputGroupAddon className="pl-4">
          <SearchIcon className="size-5" />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="Cari nama vendor"
          placeholder="Cari nama vendor"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="text-body-lg"
        />
      </InputGroup>

      {names.length > 0 && (
        <div
          role="group"
          aria-label="Jenis barang"
          className="flex gap-2 overflow-x-auto md:flex-wrap"
        >
          {names.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === item}
              onClick={() => setItem(name)}
              className={cn(
                "text-body-sm focus-visible:ring-ring h-10 shrink-0 rounded-full border px-4 font-bold outline-none focus-visible:ring-4 md:h-11",
                name === item
                  ? "bg-foreground text-primary-foreground border-foreground"
                  : "bg-card",
              )}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        <div className="grid grid-cols-2 gap-2.5 md:flex md:gap-3">
          <div className="flex flex-col gap-1.5 md:w-40">
            <Label htmlFor="vendor-quantity">Jumlah</Label>
            <InputGroup className="h-11">
              <InputGroupInput
                id="vendor-quantity"
                type="number"
                inputMode="numeric"
                min={1}
                placeholder="Perkiraan"
                value={quantity ?? ""}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setQuantity(Number.isInteger(n) && n > 0 ? n : null);
                }}
              />
              <InputGroupAddon align="inline-end">pcs</InputGroupAddon>
            </InputGroup>
          </div>
          <div className="flex flex-col gap-1.5 md:w-48">
            <Label htmlFor="vendor-before">Sampai sebelum</Label>
            <DateField
              id="vendor-before"
              value={before}
              onChange={setBefore}
              min={shiftDate(today, 1)}
              title="Sampai sebelum"
              className="h-11"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 md:ml-auto">
          <span className="text-caption text-foreground-secondary font-bold tracking-[0.06em] uppercase md:hidden">
            {rows.length} vendor
          </span>
          <nav
            aria-label="Urutkan"
            className="bg-card flex rounded-full border p-1.25"
          >
            {SORTS.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={sort === s.key}
                onClick={() => setSort(s.key)}
                className={cn(
                  "text-body-sm rounded-full px-3.5 py-2.25 whitespace-nowrap md:px-4",
                  sort === s.key
                    ? "bg-foreground text-primary-foreground font-bold"
                    : "text-foreground-secondary font-semibold",
                )}
              >
                {/* Teks tebal tak terlihat menjaga lebar tombol tetap saat aktif/tidak. */}
                <span className="grid justify-items-center md:hidden">
                  <span
                    aria-hidden
                    className="invisible col-start-1 row-start-1 font-bold"
                  >
                    {s.short}
                  </span>
                  <span className="col-start-1 row-start-1">{s.short}</span>
                </span>
                <span className="hidden justify-items-center md:grid">
                  <span
                    aria-hidden
                    className="invisible col-start-1 row-start-1 font-bold"
                  >
                    {s.label}
                  </span>
                  <span className="col-start-1 row-start-1">{s.label}</span>
                </span>
              </button>
            ))}
          </nav>
        </div>
      </div>
      {editable && !canRequest && (
        <p className="text-caption text-warning -mt-1.5 md:-mt-3">
          Isi jumlah dan tanggal sampai untuk minta penawaran.
        </p>
      )}

      <Card className="gap-0 overflow-hidden py-0 max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        <div
          className={cn(
            "bg-muted text-caption text-foreground-secondary hidden px-5.75 py-3 font-bold tracking-[0.06em] whitespace-nowrap uppercase",
            columns,
          )}
        >
          <span>{rows.length} vendor</span>
          <span>Ulasan PIC</span>
          <span className="text-right">Harga / pcs</span>
          <span className="text-center">Min. order</span>
          <span className="text-center">Bisa sampai</span>
          {context && <span />}
        </div>

        {rows.length === 0 ? (
          <div className="bg-card flex flex-col items-center gap-2 rounded-xl border px-5.75 py-8 text-center md:rounded-none md:border-0">
            <p className="text-body-sm text-muted-foreground">
              {vendors.length
                ? "Belum ada vendor untuk jenis barang ini. Coba pilih jenis barang lain."
                : "Belum ada vendor yang terdaftar di Merchee."}
            </p>
            {/* Jalan keluar supaya PIC tidak buntu: barang ini dibeli di toko saja. */}
            {context?.poStatus === "DRAFT" && (
              <Link
                href={`/dashboard/po/${context.poId}/vendor?${new URLSearchParams({ toko: context.productId })}`}
                className="text-primary text-body-sm font-bold hover:underline"
              >
                Beli di toko (non-Merchee)
              </Link>
            )}
          </div>
        ) : (
          <ul className="flex flex-col gap-3 md:gap-0 md:divide-y">
            {rows.map((row) => (
              <li
                key={row.id}
                className={cn(
                  "bg-card shadow-card rounded-xl border p-4 md:rounded-none md:border-0 md:px-5.75 md:py-4 md:shadow-none",
                  row.selected && "max-md:border-primary max-md:border-2",
                )}
              >
                {/* HP: kartu */}
                <div className="flex flex-col gap-2.5 md:hidden">
                  <div className="flex items-center gap-3">
                    <VendorName row={row} />
                    {rating(row, true)}
                  </div>
                  {row.excerpt && <Excerpt>{row.excerpt}</Excerpt>}
                  <div className="flex items-end justify-between gap-3 border-t pt-2.5">
                    <div className="flex flex-col">
                      <span className="text-[20px] font-extrabold tracking-[-0.02em]">
                        {rupiah(row.price)}
                        <span className="text-label text-foreground-secondary font-semibold">
                          {" "}
                          / pcs
                        </span>
                      </span>
                      <span className="text-caption text-foreground-secondary">
                        {note(row)}
                      </span>
                    </div>
                    <div className="text-label text-foreground-secondary flex flex-col items-end">
                      <span>
                        Min.{" "}
                        <b className={unmetText(row, "minimum")}>
                          {row.minimum} pcs
                        </b>
                      </span>
                      <span>
                        Sampai{" "}
                        <b className={unmetText(row, "date")}>
                          {shortDate(row.arrival)}
                        </b>
                      </span>
                    </div>
                  </div>
                  {action(row, true)}
                </div>

                {/* Desktop: baris tabel */}
                <div className={cn("hidden", columns)}>
                  <VendorName row={row} />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    {rating(row)}
                    {row.excerpt && <Excerpt>{row.excerpt}</Excerpt>}
                  </div>
                  <div className="flex flex-col items-end text-right">
                    <span className="text-[22px] font-extrabold tracking-[-0.02em]">
                      {rupiah(row.price)}
                    </span>
                    <span className="text-caption text-foreground-secondary">
                      {note(row)}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "text-body-sm text-center font-bold",
                      unmetText(row, "minimum"),
                    )}
                  >
                    {row.minimum} pcs
                  </span>
                  <span
                    className={cn(
                      "text-body-sm text-center font-bold",
                      unmetText(row, "date"),
                    )}
                  >
                    {shortDate(row.arrival)}
                  </span>
                  {context && (
                    <div className="flex justify-center">{action(row)}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-col items-center gap-2 py-4 md:flex-row md:justify-between md:border-t md:px-5.75">
          <p className="text-body-sm text-foreground-secondary">
            Vendor kamu belum ada di Merchee?
          </p>
          <Button
            variant="dashed"
            size="md"
            onClick={() => setInviting(true)}
            className="md:bg-card md:border-input md:text-foreground md:border-solid"
          >
            + Undang vendor sendiri
          </Button>
        </div>
      </Card>

      <ReviewsSheet vendor={reviewsOf} onClose={() => setReviewsOf(null)} />
      <InviteSheet open={inviting} onOpenChange={setInviting} />
    </div>
  );
}

// hover disabled button dengan alasan
function withReason(reason: string | null, button: ReactNode) {
  return reason ? <ReasonTip reason={reason}>{button}</ReasonTip> : button;
}

const unmetText = (row: VendorRow, key: Unmet) =>
  row.unmet.includes(key) ? "text-destructive" : "text-foreground";

function VendorName({ row }: { row: VendorRow }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <span className="bg-accent text-accent-foreground flex size-11 shrink-0 items-center justify-center rounded-[14px] text-[18px] font-extrabold md:size-12.5">
        {row.name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-body-lg truncate font-extrabold">{row.name}</span>
        <span className="text-label text-foreground-secondary truncate">
          {row.city}
          {row.doneOrders > 0 && ` · ${row.doneOrders} PO selesai`}
        </span>
      </span>
    </span>
  );
}

function Excerpt({ children }: { children: ReactNode }) {
  return (
    <p className="text-label text-foreground-secondary line-clamp-2">
      “{children}”
    </p>
  );
}
