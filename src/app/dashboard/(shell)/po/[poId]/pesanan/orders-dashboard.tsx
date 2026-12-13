"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckIcon, EllipsisIcon, MailIcon, SearchIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { ImageViewer } from "@/components/image-viewer";
import { LoadError } from "@/components/load-failed";
import { PhaseSteps } from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  getOrdersSummary,
  listOrders,
  listProofsToReview,
  paymentProofSrc,
} from "@/lib/api/endpoints";
import type {
  OrdersSummary,
  OrderStatus,
  PicOrder,
  ProofToReview,
} from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { copyText } from "@/lib/copy-text";
import { publicPoUrl, rupiah, shortDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

import { ListSkeleton, usePo } from "../po-context";
import { ClosePoDialog } from "./close-po-dialog";
import { ProofReview } from "./proof-review";
import { usePaymentReminders } from "../use-payment-reminders";
import type { UnpaidReminder } from "@/lib/api/types";

type StatusFilter = keyof OrdersSummary["counts"];
type Chip = OrdersSummary["subsectionChips"][number];

const DAY = 24 * 60 * 60 * 1000;

export function OrdersDashboard() {
  const { po } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;

  const summary = useApi(`orders-summary:${po.id}`, () =>
    getOrdersSummary(po.id),
  );
  const orders = useApi(`orders:${po.id}`, () => listOrders(po.id));
  const unpaid = summary.data?.counts.UNPAID ?? 0;
  const reminder = usePaymentReminders(po.id, unpaid);

  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [subsection, setSubsection] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [review, setReview] = useState<{
    queue: ProofToReview[];
    index: number;
  } | null>(null);
  const [closing, setClosing] = useState(false);
  const closed = po.status === "CLOSED" || po.status === "COMPLETED";
  // PO Selesai: semua halaman hanya baca.
  const readOnly = po.status === "COMPLETED";

  // Dibuka, Ditutup, dan Selesai boleh di sini (yang Selesai hanya dibaca).
  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
  }, [po.status, base, router]);

  // `?cek=1` (dari banner Rekap): langsung buka panel cek bukti.
  const reviewRequested = useSearchParams().get("cek") === "1";
  useEffect(() => {
    if (!reviewRequested || readOnly) return;
    let active = true;
    listProofsToReview(po.id).then(
      (queue) => active && queue.length && setReview({ queue, index: 0 }),
      () => {},
    );
    return () => {
      active = false;
    };
  }, [reviewRequested, readOnly, po.id]);

  function reloadAll() {
    summary.reload();
    orders.reload();
    reminder.reload();
  }

  async function openReview(orderId?: string) {
    try {
      const queue = await listProofsToReview(po.id);
      if (!queue.length) return reloadAll();
      const index = Math.max(
        0,
        queue.findIndex((q) => q.id === orderId),
      );
      setReview({ queue, index });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toast.add({ title: "Bukti gagal dimuat. Coba lagi.", type: "error" });
    }
  }

  // Bukti yang sudah diterima/ditolak keluar dari antrean, bukti terakhir menutup panel.
  function resolved(orderId: string) {
    reloadAll();
    setReview((r) => {
      if (!r) return r;
      const queue = r.queue.filter((q) => q.id !== orderId);
      if (!queue.length) return null;
      return { queue, index: r.index >= queue.length ? 0 : r.index };
    });
  }

  const error = summary.error ?? orders.error;
  const counts = summary.data?.counts;
  const empty = counts?.ALL === 0;
  const current = review?.queue[review.index];

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <Header empty={empty} closed={closed} onClose={() => setClosing(true)} />

      {error ? (
        <LoadError
          error={error}
          title="Pesanan gagal dimuat"
          onRetry={reloadAll}
        />
      ) : !summary.data || !orders.data ? (
        <>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3.5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-21 rounded-xl md:h-25" />
            ))}
          </div>
          <ListSkeleton />
        </>
      ) : (
        <>
          <StatusCards
            summary={summary.data}
            selected={status}
            onSelect={setStatus}
            disabled={empty}
          />
          {empty ? (
            <EmptyOrders />
          ) : (
            <div
              className={cn(
                "flex flex-col gap-3.5 md:grid md:items-start md:gap-5",
                current && "md:grid-cols-[minmax(0,1fr)_22.5rem]",
              )}
            >
              <OrdersTable
                orders={filterOrders(orders.data, status, subsection, search)}
                total={orders.data.length}
                subsections={subsectionStats(
                  summary.data.subsectionChips,
                  orders.data,
                )}
                subsection={subsection}
                onSubsection={setSubsection}
                status={status}
                onStatus={setStatus}
                search={search}
                onSearch={setSearch}
                unpaid={reminder.data?.unpaidCount ?? unpaid}
                canRemind={reminder.canRemind}
                reminders={reminder.data?.unpaidBuyers ?? []}
                readOnly={readOnly}
                onRemind={reminder.remind}
                reviewingId={current?.id}
                onReview={openReview}
              />
              {review && current && (
                <ProofReview
                  key={current.id}
                  poId={po.id}
                  proof={current}
                  position={review.index + 1}
                  total={review.queue.length}
                  next={
                    review.queue.length > 1
                      ? review.queue[(review.index + 1) % review.queue.length]
                      : null
                  }
                  orderSummary={
                    orders.data.find((o) => o.id === current.id)?.orderSummary
                  }
                  onSkip={() =>
                    setReview(
                      (r) =>
                        r && { ...r, index: (r.index + 1) % r.queue.length },
                    )
                  }
                  onPrev={() =>
                    setReview(
                      (r) =>
                        r && {
                          ...r,
                          index:
                            (r.index - 1 + r.queue.length) % r.queue.length,
                        },
                    )
                  }
                  onResolved={resolved}
                  onClose={() => setReview(null)}
                />
              )}
              {/* Di luar ProofReview, karena panel itu dipasang ulang tiap ganti bukti. */}
              <p aria-live="polite" className="sr-only">
                {review &&
                  current &&
                  `Bukti ${review.index + 1} dari ${review.queue.length}: ${current.buyerName}`}
              </p>
            </div>
          )}
        </>
      )}

      {closed ? (
        <BottomBar>
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href={`${base}/bayar-vendor`} />}
            className="w-full"
          >
            Lanjut ke bayar vendor →
          </Button>
        </BottomBar>
      ) : (
        !empty &&
        counts && (
          <>
            <BottomBar>
              <Button
                size="lg"
                className="w-full"
                onClick={() => setClosing(true)}
              >
                Tutup PO &amp; lanjut ke rekap →
              </Button>
            </BottomBar>
            <ClosePoDialog
              open={closing}
              onOpenChange={setClosing}
              unpaid={counts.UNPAID}
              pending={counts.PENDING_VERIFICATION}
              onReview={() => openReview()}
            />
          </>
        )
      )}
    </div>
  );
}

/** Lunas = sudah disetujui, termasuk tahap sesudahnya (dikirim ke vendor, dst.). */
const isPaid = (s: OrderStatus) =>
  s !== "UNPAID" && s !== "PENDING_VERIFICATION" && s !== "REJECTED";

type SubsectionStat = {
  name: string;
  total: number;
  /** Belum bayar atau buktinya ditolak. */
  unpaid: number;
  pending: number;
};

/**
 * Hitungan per bidang dari daftar pesanan. Bukti yang belum dicek tidak dianggap
 * lunas (angka `unpaidCount` dari ringkasan BE hanya menghitung yang belum bayar).
 */
function subsectionStats(chips: Chip[], orders: PicOrder[]): SubsectionStat[] {
  return chips.map(({ name }) => {
    const mine = orders.filter((o) => o.subsectionName === name);
    return {
      name,
      total: mine.length,
      unpaid: mine.filter(
        (o) => o.status === "UNPAID" || o.status === "REJECTED",
      ).length,
      pending: mine.filter((o) => o.status === "PENDING_VERIFICATION").length,
    };
  });
}

function statText(s: SubsectionStat) {
  if (!s.total) return "belum ada pesanan";
  const parts = [
    s.unpaid > 0 && `${s.unpaid} belum lunas`,
    s.pending > 0 && `${s.pending} perlu dicek`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "lunas semua";
}

// Filter dikerjakan di sini dari satu kali ambil data supaya langsung terasa.
// Bidang dicocokkan lewat nama karena item pesanan belum punya subsectionId.
function filterOrders(
  orders: PicOrder[],
  status: StatusFilter,
  subsection: string | null,
  search: string,
) {
  const q = search.trim().toLowerCase();
  return orders.filter(
    (o) =>
      (status === "ALL" ||
        (status === "PAID" ? isPaid(o.status) : o.status === status)) &&
      (!subsection || o.subsectionName === subsection) &&
      (!q || o.buyerName.toLowerCase().includes(q)),
  );
}

function Header({
  empty,
  closed,
  onClose,
}: {
  empty: boolean;
  closed: boolean;
  onClose: () => void;
}) {
  const { po } = usePo();
  const [now] = useState(Date.now);
  const [menuOpen, setMenuOpen] = useState(false);
  const base = `/dashboard/po/${po.id}`;
  const url = publicPoUrl(po.publicSlug);
  const days = po.orderDeadline
    ? Math.ceil((new Date(po.orderDeadline).getTime() - now) / DAY)
    : null;
  const copyLink = () => copyText(url, "Link berhasil disalin");

  return (
    <header className="flex flex-col gap-3 md:gap-5">
      <div className="flex items-start justify-between gap-4 md:items-end">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-label text-foreground-secondary hidden font-semibold md:block">
            <Link href="/dashboard" className="hover:underline">
              PO saya
            </Link>{" "}
            / {po.title}
          </p>
          <h1 className="md:text-h1 text-[22px] leading-[1.15] font-extrabold tracking-[-0.03em]">
            {po.title}
          </h1>
          <p className="text-body-sm text-foreground-secondary flex flex-wrap items-center gap-2">
            {closed ? (
              <Badge className="bg-foreground text-primary-foreground">
                {po.status === "COMPLETED" ? "Selesai" : "Ditutup"}
              </Badge>
            ) : (
              <Badge>Dibuka</Badge>
            )}
            {!closed && po.orderDeadline && (
              <span>
                Tutup {shortDateTime(po.orderDeadline)}
                {days !== null && (
                  <span className="hidden md:inline">
                    {" · "}
                    {days > 0 ? `${days} hari lagi` : "sudah lewat"}
                  </span>
                )}
              </span>
            )}
          </p>
        </div>

        <div className="hidden shrink-0 gap-2.5 md:flex">
          {closed ? (
            <Button
              size="lg"
              nativeButton={false}
              render={<Link href={`${base}/bayar-vendor`} />}
              className="md:h-12"
            >
              Lanjut ke bayar vendor →
            </Button>
          ) : empty ? (
            // belum ada pesanan, tombol lanjut belum bisa dipakai.
            <Button size="lg" disabled className="md:h-12">
              Lanjut ke rekap →
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                size="lg"
                onClick={copyLink}
                className="md:h-12"
              >
                Salin link PO
              </Button>
              <Button size="lg" onClick={onClose} className="md:h-12">
                Tutup PO &amp; lanjut ke rekap →
              </Button>
            </>
          )}
        </div>

        <Button
          variant="outline"
          size="icon"
          aria-label="Menu PO"
          className="shrink-0 rounded-md md:hidden"
          onClick={() => setMenuOpen(true)}
        >
          <EllipsisIcon />
        </Button>
        <Drawer open={menuOpen} onOpenChange={setMenuOpen} showSwipeHandle>
          <DrawerContent>
            <div className="flex flex-col gap-2 px-4.5 pt-2 pb-6">
              <DrawerTitle className="text-h6 pb-1">{po.title}</DrawerTitle>
              <Button
                variant="outline"
                size="lg"
                onClick={() => {
                  setMenuOpen(false);
                  copyLink();
                }}
              >
                Salin link PO
              </Button>
              <Button
                variant="outline"
                size="lg"
                nativeButton={false}
                render={<Link href={`/po/${po.publicSlug}`} target="_blank" />}
              >
                Lihat sebagai pembeli
              </Button>
            </div>
          </DrawerContent>
        </Drawer>
      </div>

      {/* Tahap 1 sudah lewat dan wizard tidak bisa dibuka lagi setelah PO dibuka. */}
      {/* Rekap: konfirmasi Tutup PO yang sama dengan tombol biru. */}
      <PhaseSteps
        current={2}
        po={po}
        onNext={closed || empty ? undefined : onClose}
        className="md:hidden"
      />
      <PhaseSteps
        current={2}
        large
        po={po}
        onNext={closed || empty ? undefined : onClose}
        className="hidden md:flex"
      />
    </header>
  );
}

const cards: { key: StatusFilter; label: string }[] = [
  { key: "ALL", label: "Semua" },
  { key: "PENDING_VERIFICATION", label: "Perlu dicek" },
  { key: "PAID", label: "Lunas" },
  { key: "UNPAID", label: "Belum bayar" },
];

/** Kartu angka per status; klik = filter tabel. */
function StatusCards({
  summary,
  selected,
  onSelect,
  disabled,
}: {
  summary: OrdersSummary;
  selected: StatusFilter;
  onSelect: (status: StatusFilter) => void;
  disabled: boolean;
}) {
  const { counts, paidPercentage } = summary;
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3.5">
      {cards.map(({ key, label }) => {
        const active = !disabled && selected === key;
        // Ada bukti yang menunggu: kartunya ditandai biru.
        const attention =
          !active && key === "PENDING_VERIFICATION" && counts[key] > 0;
        return (
          <button
            key={key}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onSelect(key)}
            className={cn(
              "bg-card shadow-card focus-visible:ring-ring flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left outline-none focus-visible:ring-4 md:p-5",
              !disabled && "hover:border-primary",
              active &&
                "border-primary ring-primary md:bg-foreground md:text-primary-foreground md:border-foreground md:shadow-card-raised ring-1 md:ring-0",
              attention && "md:border-primary md:ring-primary md:ring-1",
            )}
          >
            <span
              className={cn(
                "text-body-sm font-semibold",
                attention && "md:text-primary",
              )}
            >
              {label}
            </span>
            <span className="flex items-baseline gap-1">
              <span
                className={cn(
                  "text-[26px] leading-none font-extrabold tracking-[-0.02em] md:text-[36px]",
                  disabled && "text-foreground-secondary",
                )}
              >
                {counts[key]}
              </span>
              {key === "PAID" && !disabled && (
                <span className="text-body-sm font-bold">/ {counts.ALL}</span>
              )}
            </span>
            {key === "PAID" && !disabled && (
              <span
                className={cn(
                  "text-caption text-foreground-secondary",
                  active && "md:text-primary-foreground/70",
                )}
              >
                {counts.ALL - counts.PAID} belum · {paidPercentage}% lunas
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function OrdersTable({
  orders,
  total,
  subsections,
  subsection,
  onSubsection,
  status,
  onStatus,
  search,
  onSearch,
  unpaid,
  canRemind,
  reminders,
  onRemind,
  reviewingId,
  onReview,
  readOnly = false,
}: {
  orders: PicOrder[];
  total: number;
  subsections: SubsectionStat[];
  subsection: string | null;
  onSubsection: (name: string | null) => void;
  status: StatusFilter;
  onStatus: (status: StatusFilter) => void;
  search: string;
  onSearch: (value: string) => void;
  unpaid: number;
  canRemind: boolean;
  reminders: UnpaidReminder["unpaidBuyers"];
  onRemind: (orderId?: string) => void;
  reviewingId?: string;
  onReview: (orderId: string) => void;
  /** PO Selesai: tanpa cek bukti dan pengingat. */
  readOnly?: boolean;
}) {
  // PO umum tidak punya bidang: filter dan nama bidang tidak ditampilkan.
  const general = usePo().po.targetType === "GENERAL";
  const action = (o: PicOrder) => (
    <OrderAction
      order={o}
      readOnly={readOnly}
      canRemind={canRemind}
      reminder={reminders.find(({ id }) => id === o.id)}
      onRemind={() => onRemind(o.id)}
      onReview={() => onReview(o.id)}
    />
  );

  return (
    <section className="md:bg-card md:shadow-card flex min-w-0 flex-col gap-3 md:gap-0 md:overflow-hidden md:rounded-xl md:border">
      <div className="flex flex-col gap-3 md:p-4.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {!readOnly && (
            <Button
              variant="outline"
              size="lg"
              disabled={!canRemind || unpaid === 0}
              onClick={() => onRemind()}
              className="md:order-last md:h-11 md:rounded-full"
            >
              <MailIcon className="hidden md:block" />
              Email pengingat ke {unpaid} orang
            </Button>
          )}
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <div className="relative md:w-72">
              <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2" />
              <Input
                type="search"
                value={search}
                placeholder="Cari nama"
                aria-label="Cari nama"
                onChange={(e) => onSearch(e.target.value)}
                className="rounded-full pl-10.5 md:h-11"
              />
            </div>
            <div className="flex gap-2">
              {!general && (
                <Select
                  items={[
                    { value: null, label: "Semua bidang" },
                    ...subsections.map((s) => ({
                      value: s.name,
                      label: s.name,
                    })),
                  ]}
                  value={subsection}
                  onValueChange={onSubsection}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Filter bidang"
                    className="text-body-sm min-w-0 flex-1 rounded-full md:w-48 md:flex-none"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={null}>Semua bidang</SelectItem>
                    {subsections.map((s) => (
                      <SelectItem key={s.name} value={s.name}>
                        <span className="flex flex-1 items-center justify-between gap-4">
                          {s.name}
                          <span
                            className={cn(
                              "text-caption font-bold",
                              s.unpaid > 0
                                ? "text-destructive"
                                : s.pending > 0
                                  ? "text-warning"
                                  : "text-accent-foreground",
                            )}
                          >
                            {statText(s)}
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Select
                items={cards.map(({ key, label }) => ({
                  value: key,
                  label: key === "ALL" ? "Semua status" : label,
                }))}
                value={status}
                onValueChange={(next) => next && onStatus(next)}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filter status"
                  className="text-body-sm min-w-0 flex-1 rounded-full md:w-44 md:flex-none"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {cards.map(({ key, label }) => (
                    <SelectItem key={key} value={key}>
                      {key === "ALL" ? "Semua status" : label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>

      {orders.length === 0 ? (
        <p className="text-body-sm text-foreground-secondary py-10 text-center md:border-t">
          Tidak ada pesanan yang cocok.
        </p>
      ) : (
        <>
          {/* Desktop: tabel */}
          <table className="hidden w-full md:table">
            <thead className="bg-muted text-caption text-foreground-secondary text-left font-bold tracking-[0.06em] uppercase">
              <tr>
                <th className="py-3 pl-4.5 font-bold">Nama</th>
                <th className="py-3 font-bold">Pesanan</th>
                <th className="py-3 text-right font-bold">Total</th>
                <th className="py-3 pl-6 font-bold">Status</th>
                <th className="py-3 pr-4.5">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((o) => {
                const [first, ...rest] = o.orderSummary.split(" + ");
                return (
                  <tr
                    key={o.id}
                    className={cn(
                      o.id === reviewingId &&
                        "bg-muted shadow-[inset_3px_0_0_var(--color-primary)]",
                    )}
                  >
                    <td className="py-3.5 pl-4.5">
                      <p className="text-body font-bold">{o.buyerName}</p>
                      {!general && (
                        <p className="text-label text-foreground-secondary">
                          {o.subsectionName}
                        </p>
                      )}
                    </td>
                    <td className="text-body-sm py-3.5 pr-4">
                      <p className="font-bold">{first}</p>
                      {rest.length > 0 && (
                        <p className="text-label text-foreground-secondary">
                          + {rest.join(" + ")}
                        </p>
                      )}
                      {o.note && (
                        <p className="text-label text-foreground-secondary">
                          {o.note}
                        </p>
                      )}
                    </td>
                    <td className="text-body py-3.5 text-right font-extrabold whitespace-nowrap">
                      {rupiah(o.totalAmount)}
                    </td>
                    <td className="py-3.5 pl-6">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="py-3.5 pr-4.5 text-right">{action(o)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* HP: kartu */}
          <ul className="flex flex-col gap-2.5 md:hidden">
            {orders.map((o) => (
              <li
                key={o.id}
                className="bg-card shadow-card flex flex-col gap-3 rounded-xl border p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-body-lg font-extrabold">{o.buyerName}</p>
                    <p className="text-label text-foreground-secondary">
                      {!general && `${o.subsectionName} · `}
                      {o.orderSummary}
                      {o.note && ` · ${o.note}`}
                    </p>
                  </div>
                  <StatusBadge status={o.status} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-body-lg font-extrabold">
                    {rupiah(o.totalAmount)}
                  </span>
                  {action(o)}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="text-label text-foreground-secondary text-center md:hidden">
        {orders.length} dari {total} pesanan
      </p>
    </section>
  );
}

function StatusBadge({ status }: { status: OrderStatus }) {
  if (status === "UNPAID") return <Badge variant="outline">Belum bayar</Badge>;
  if (status === "PENDING_VERIFICATION")
    return <Badge variant="warning">Perlu dicek</Badge>;
  if (status === "REJECTED")
    return <Badge variant="destructive">Ditolak</Badge>;
  // Status sesudah lunas (dikirim ke vendor, produksi, dst.) tetap terhitung lunas.
  return (
    <Badge variant="info">
      <CheckIcon strokeWidth={3} />
      Lunas
    </Badge>
  );
}

function OrderAction({
  order,
  readOnly,
  canRemind,
  reminder,
  onRemind,
  onReview,
}: {
  order: PicOrder;
  readOnly?: boolean;
  canRemind: boolean;
  reminder?: UnpaidReminder["unpaidBuyers"][number];
  onRemind: () => void;
  onReview: () => void;
}) {
  // Bukti yang sudah dicek (disetujui/ditolak) tetap bisa dilihat, juga saat PO selesai.
  if (
    order.proofImageUrl &&
    (readOnly ||
      (order.status !== "PENDING_VERIFICATION" && order.status !== "UNPAID"))
  )
    return (
      <ImageViewer
        src={paymentProofSrc(order.id)}
        alt={`Bukti transfer ${order.buyerName}`}
        label="Lihat bukti"
      />
    );
  if (readOnly) return null;
  if (order.status === "PENDING_VERIFICATION")
    return (
      <Button
        size="md"
        onClick={onReview}
        className="md:bg-foreground md:hover:bg-foreground/90 md:shadow-none"
      >
        Cek bukti
      </Button>
    );
  if (order.status === "UNPAID") {
    if (reminder?.sentAt) {
      const time = new Intl.DateTimeFormat("id-ID", {
        timeStyle: "short",
        timeZone: "Asia/Jakarta",
      });
      return (
        <span>
          Diingatkan pukul {time.format(new Date(reminder.sentAt))} WIB
        </span>
      );
    }
    if (reminder?.state === "QUEUED" || reminder?.state === "SENDING")
      return <span>Dalam antrean</span>;
    return (
      <Button
        variant="outline"
        size="md"
        disabled={!canRemind}
        onClick={onRemind}
      >
        <MailIcon className="hidden md:block" />
        {reminder?.state === "FAILED" ? "Gagal · Coba lagi" : "Ingatkan"}
      </Button>
    );
  }
  // Aksi untuk pesanan ditolak belum ditentukan, sementara tanpa tombol.
  return null;
}

// Belum ada pesanan
function EmptyOrders() {
  const { po } = usePo();
  const url = publicPoUrl(po.publicSlug);
  return (
    <section className="bg-card shadow-card flex flex-col gap-4 rounded-xl border p-4.5 md:items-center md:border-2 md:border-dashed md:bg-transparent md:px-8 md:py-12 md:text-center md:shadow-none">
      <div className="flex flex-col gap-2">
        <h2 className="text-h5 md:text-h3">Belum ada pesanan</h2>
        <p className="text-body text-foreground-secondary">
          Bagikan link PO ke grup staff.
          <span className="hidden md:inline">
            {" "}
            Pesanan muncul di sini begitu ada yang memesan.
          </span>
        </p>
      </div>
      <div className="bg-muted md:border-primary flex w-full items-center gap-2 rounded-lg border p-1.5 pl-3.5 md:w-96 md:pl-4">
        <span className="text-body min-w-0 flex-1 truncate text-left font-bold">
          {url.replace(/^https?:\/\//, "")}
        </span>
        <Button
          size="md"
          className="md:bg-foreground md:shadow-none"
          onClick={() => copyText(url, "Link berhasil disalin")}
        >
          Salin link
        </Button>
      </div>
      <Button
        variant="link"
        nativeButton={false}
        render={<Link href={`/po/${po.publicSlug}`} target="_blank" />}
        className="text-body-sm self-center"
      >
        Lihat sebagai pembeli
      </Button>
    </section>
  );
}
