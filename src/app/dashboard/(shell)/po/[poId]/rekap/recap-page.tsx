"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, EllipsisIcon, MailIcon, SearchIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { LoadError } from "@/components/load-failed";
import { PhaseSteps } from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  getOrdersSummary,
  getRecapByBuyer,
  getRecapByProduct,
  getRecapBySubsection,
  getUnpaidReminder,
  listVendorOrders,
  recapExportUrl,
  sendVendorOrder,
  vendorSpecUrl,
} from "@/lib/api/endpoints";
import type { RecapBuyer, RecapProduct, VendorOrder } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { copyText } from "@/lib/copy-text";
import { downloadUrl } from "@/lib/files";
import { rupiah, shortDateTime } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { ListSkeleton, usePo } from "../po-context";
import { ProductRecapList } from "./product-recap";
import {
  isReady,
  VendorPanel,
  withDraft,
  type VendorDraft,
} from "./vendor-panel";

type Tab = "product" | "subsection" | "buyer";
const tabs: { key: Tab; label: string }[] = [
  { key: "product", label: "Per barang" },
  { key: "subsection", label: "Per bidang" },
  { key: "buyer", label: "Per orang" },
];
const NO_VENDOR = "Vendor belum diisi";

/** Tahap 3 "Rekap & kirim" (hi-fi 30–31). */
export function RecapPage() {
  const { po } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;

  const summary = useApi(`orders-summary:${po.id}`, () =>
    getOrdersSummary(po.id),
  );
  const unpaid = summary.data?.counts.UNPAID ?? 0;
  const pending = summary.data?.counts.PENDING_VERIFICATION ?? 0;
  const reminder = useApi(unpaid > 0 ? `unpaid-reminder:${po.id}` : null, () =>
    getUnpaidReminder(po.id),
  );
  const byProduct = useApi(`recap-product:${po.id}`, () =>
    getRecapByProduct(po.id),
  );
  const vendors = useApi(`vendor-orders:${po.id}`, () =>
    listVendorOrders(po.id),
  );

  const [tab, setTab] = useState<Tab>("product");
  const [vendor, setVendor] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, VendorDraft>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sent, setSent] = useState<{ vo: VendorOrder; at: string } | null>(
    null,
  );

  // Halaman ini untuk PO yang sudah ditutup.
  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  // PO Selesai: hanya baca (tanpa kirim, upload, dan ubah rekening).
  const readOnly = po.status === "COMPLETED";
  const vendorOrders = vendors.data?.orders ?? [];
  // WBS: tombol utama mengirim ke vendor pertama yang belum dikirim.
  const next = vendorOrders.find(
    (v) => v.sendStatus === "NOT_SENT" && v.paymentScheme !== "ONLINE_STORE",
  );

  function setDraft(id: string, draft: VendorDraft) {
    setDrafts((all) => ({ ...all, [id]: { ...all[id], ...draft } }));
  }

  async function send(vo: VendorOrder) {
    if (!isReady(vo, drafts[vo.id]) || sendingId) return;
    const { bankAccount, proofUrl } = withDraft(vo, drafts[vo.id]);
    setSendingId(vo.id);
    try {
      const result = await sendVendorOrder(po.id, vo.id, {
        bankAccount: bankAccount ?? undefined,
        proofUrl: proofUrl!,
      });
      if (vo.paymentScheme === "ONLINE_STORE")
        toast.add({
          title: `Pembelian di ${vo.vendorName} dicatat`,
          type: "success",
        });
      else {
        // Sprint 1: vendor belum punya akun, rincian ukuran dikirim PIC sendiri.
        downloadUrl(vendorSpecUrl(po.id, vo.id));
        setSent({ vo, at: result.sentAt });
      }
      vendors.reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.code === "VENDOR_ORDER_INCOMPLETE")
        toast.add({
          title: "Lengkapi rekening dan bukti bayar dulu",
          type: "error",
        });
      else toastSaveFailed(() => send(vo));
    } finally {
      setSendingId(null);
    }
  }

  const ready = next ? isReady(next, drafts[next.id]) : false;
  const sendLabel = next
    ? `Kirim pesanan ke ${next.vendorName} →`
    : "Semua vendor terkirim";
  const sendButton = (className?: string) => (
    <Button
      size="lg"
      disabled={!next || !ready || !!sendingId}
      title={
        next && !ready
          ? `Isi rekening dan upload ${next.paymentScheme === "DP_50" ? "bukti DP" : "bukti bayar"} dulu`
          : undefined
      }
      onClick={() => next && send(next)}
      className={className}
    >
      {sendLabel}
    </Button>
  );

  const products = byProduct.data ?? [];
  const vendorChips = countByVendor(products);
  const filter = (list: RecapProduct[]) =>
    vendor ? list.filter((p) => recapVendorKey(p) === vendor) : list;
  const matchingProductIds = vendor
    ? new Set(filter(products).map((p) => p.productId))
    : null;

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <Header
        orders={summary.data?.counts.ALL}
        paid={summary.data?.counts.PAID}
        action={!readOnly && sendButton("md:h-12")}
      />

      {vendors.data?.missingAssignment && (
        <p className="text-warning">
          Isi vendor dan modal barang di halaman Keuangan sebelum mengirim semua
          pesanan.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {vendorOrders.some((vendor) => vendor.sendStatus === "SENT") && (
          <Link className="underline" href={`${base}/produksi`}>
            Buka Produksi
          </Link>
        )}
        <Link className="underline" href={`${base}/keuangan`}>
          Buka Keuangan
        </Link>
      </div>

      {!readOnly && (unpaid > 0 || pending > 0) && (
        <Banner
          unpaid={unpaid}
          pending={pending}
          canRemind={!!reminder.data}
          onRemind={() =>
            reminder.data &&
            copyText(reminder.data.bulkReminderTemplate, "Pesan disalin")
          }
        />
      )}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <nav className="bg-card flex w-full rounded-full border p-1.25 md:w-fit">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "text-body-sm flex-1 rounded-full px-4 py-2.25 whitespace-nowrap md:flex-none md:px-4.5",
                tab === t.key
                  ? "bg-foreground text-primary-foreground font-bold"
                  : "text-foreground-secondary font-semibold",
              )}
            >
              {t.label}
            </button>
          ))}
        </nav>
        {/* Hi-fi 30: filter vendor hanya di desktop. */}
        {vendorChips.length > 1 && (
          <div className="hidden flex-wrap justify-end gap-2 md:flex">
            <VendorChip active={!vendor} onClick={() => setVendor(null)}>
              Semua vendor
            </VendorChip>
            {vendorChips.map(([key, { name, count }]) => (
              <VendorChip
                key={key}
                active={vendor === key}
                onClick={() => setVendor(key)}
              >
                {name}{" "}
                <span className="text-foreground-secondary font-semibold">
                  {count}
                </span>
              </VendorChip>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,1fr)_23rem] md:items-start md:gap-6">
        <div className="min-w-0">
          {tab === "product" &&
            (byProduct.error ? (
              <LoadError
                error={byProduct.error}
                title="Rekap gagal dimuat"
                onRetry={byProduct.reload}
              />
            ) : !byProduct.data ? (
              <ListSkeleton />
            ) : (
              <ProductRecapList products={filter(products)} />
            ))}
          {tab === "subsection" && <SubsectionTab filter={filter} />}
          {tab === "buyer" && (
            <BuyerTab matchingProductIds={matchingProductIds} />
          )}
        </div>

        {vendors.error ? (
          <LoadError
            error={vendors.error}
            title="Vendor gagal dimuat"
            onRetry={vendors.reload}
          />
        ) : !vendors.data ? (
          <Skeleton className="h-80 rounded-xl" />
        ) : (
          <VendorPanel
            readOnly={readOnly}
            vendorOrders={vendorOrders}
            nextId={readOnly ? undefined : next?.id}
            drafts={drafts}
            onDraft={setDraft}
            sendingId={sendingId}
            onSend={send}
          />
        )}
      </div>

      {!readOnly && <BottomBar>{sendButton("w-full")}</BottomBar>}

      {sent && (
        <SentResult
          vo={sent.vo}
          at={sent.at}
          hasOther={vendorOrders.some(
            (v) => v.sendStatus === "NOT_SENT" && v.id !== sent.vo.id,
          )}
          onClose={() => setSent(null)}
        />
      )}
    </div>
  );
}

function recapVendorKey(product: RecapProduct) {
  return (
    product.vendorId ??
    JSON.stringify([
      product.vendorName?.trim().toLowerCase(),
      product.vendorSource?.trim().toLowerCase(),
    ])
  );
}

function countByVendor(products: RecapProduct[]) {
  const counts = new Map<string, { name: string; count: number }>();
  for (const p of products) {
    const key = recapVendorKey(p);
    const row = counts.get(key) ?? {
      name: p.vendorName
        ? [p.vendorName, p.vendorSource].filter(Boolean).join(" · ")
        : NO_VENDOR,
      count: 0,
    };
    row.count++;
    counts.set(key, row);
  }
  return [...counts];
}

function Header({
  orders,
  paid,
  action,
}: {
  orders?: number;
  paid?: number;
  action: ReactNode;
}) {
  const { po } = usePo();
  const [menuOpen, setMenuOpen] = useState(false);
  const base = `/dashboard/po/${po.id}`;
  const exportButton = (
    <Button
      variant="outline"
      size="lg"
      nativeButton={false}
      render={<a href={recapExportUrl(po.id)} download />}
      className="md:h-12"
    >
      Export spreadsheet
    </Button>
  );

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
            <Badge className="bg-foreground text-primary-foreground">
              {po.status === "COMPLETED" ? "Selesai" : "Ditutup"}
            </Badge>
            {orders !== undefined && (
              <span>
                {orders} pesanan · {paid} lunas
              </span>
            )}
          </p>
        </div>
        <div className="hidden shrink-0 gap-2.5 md:flex">
          {exportButton}
          {action}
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
              {exportButton}
              <Button
                variant="outline"
                size="lg"
                nativeButton={false}
                render={<Link href={`${base}/pesanan`} />}
              >
                Lihat pesanan &amp; bayar
              </Button>
            </div>
          </DrawerContent>
        </Drawer>
      </div>
      <PhaseSteps
        current={3}
        hrefs={[undefined, `${base}/pesanan`, `${base}/rekap`]}
        className="md:hidden"
      />
      <PhaseSteps
        current={3}
        large
        hrefs={[undefined, `${base}/pesanan`, `${base}/rekap`]}
        className="hidden md:flex"
      />
    </header>
  );
}

function Banner({
  unpaid,
  pending,
  canRemind,
  onRemind,
}: {
  unpaid: number;
  pending: number;
  canRemind: boolean;
  onRemind: () => void;
}) {
  const { po } = usePo();
  const parts = [
    unpaid > 0 && `${unpaid} orang belum bayar`,
    pending > 0 && `${pending} bukti belum dicek`,
  ].filter(Boolean);
  return (
    <section className="bg-warning-tint text-warning flex flex-col gap-3 rounded-xl p-4 md:flex-row md:items-center md:justify-between md:px-4.5">
      <div>
        <p className="text-body font-extrabold">{parts.join(" · ")}</p>
        <p className="text-label">Pesanan mereka tetap ikut direkap.</p>
      </div>
      <div className="flex gap-2">
        {pending > 0 && (
          <Button
            variant="outline"
            size="md"
            nativeButton={false}
            render={<Link href={`/dashboard/po/${po.id}/pesanan?cek=1`} />}
            className="max-md:bg-primary max-md:text-primary-foreground border-warning/40 bg-transparent max-md:border-transparent"
          >
            Cek bukti
          </Button>
        )}
        {unpaid > 0 && (
          // Sprint 1 belum kirim email: tombol ini menyalin pesan pengingat.
          <Button
            size="md"
            disabled={!canRemind}
            onClick={onRemind}
            className="md:bg-warning max-md:bg-card max-md:text-foreground md:shadow-none"
          >
            <MailIcon className="hidden md:block" />
            Email pengingat
            <span className="hidden md:inline"> ke {unpaid} orang</span>
          </Button>
        )}
      </div>
    </section>
  );
}

function VendorChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "text-body-sm focus-visible:ring-ring h-11 rounded-full border px-4 font-bold outline-none focus-visible:ring-4",
        active
          ? "bg-accent text-accent-foreground border-transparent"
          : "bg-card",
      )}
    >
      {children}
    </button>
  );
}

/** Tab Per bidang: tiap bidang memakai daftar barang yang sama dengan Per barang. */
function SubsectionTab({
  filter,
}: {
  filter: (list: RecapProduct[]) => RecapProduct[];
}) {
  const { po } = usePo();
  const { data, error, reload } = useApi(`recap-subsection:${po.id}`, () =>
    getRecapBySubsection(po.id),
  );
  // Endpoint ini baru ada di kontrak; selama belum dibuat BE, request-nya 404.
  if (
    error instanceof ApiError &&
    (error.status === 404 || error.status === 405)
  )
    return (
      <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border p-6 text-center">
        Rekap per bidang belum tersedia.
      </p>
    );
  if (error)
    return (
      <LoadError error={error} title="Rekap gagal dimuat" onRetry={reload} />
    );
  if (!data) return <ListSkeleton />;
  if (!data.length)
    return (
      <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border py-10 text-center">
        Belum ada pesanan.
      </p>
    );
  return (
    <div className="flex flex-col gap-5">
      {data.map((s) => (
        <section
          key={s.subsectionId ?? "none"}
          className="flex flex-col gap-2.5"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-h6">{s.name}</h3>
            <span className="text-label text-foreground-secondary">
              {s.buyerCount} orang · {s.packageCount} paket
            </span>
          </div>
          <ProductRecapList products={filter(s.products)} />
        </section>
      ))}
    </div>
  );
}

/** "Paket Staff: Kaos (L, Pendek), Tumbler (Hitam) · 2 Sticker" */
function itemsText(items: RecapBuyer["items"]) {
  const describe = (i: RecapBuyer["items"][number]) => {
    const options = Object.values(i.options);
    return `${i.quantity > 1 ? `${i.quantity} ` : ""}${i.productName}${options.length ? ` (${options.join(", ")})` : ""}`;
  };
  const packages = new Map<string, string[]>();
  const single: string[] = [];
  for (const i of items) {
    if (i.packageName)
      packages.set(i.packageName, [
        ...(packages.get(i.packageName) ?? []),
        describe(i),
      ]);
    else single.push(describe(i));
  }
  return [
    ...[...packages].map(([name, list]) => `${name}: ${list.join(", ")}`),
    ...single,
  ].join(" · ");
}

function BuyerTab({
  matchingProductIds,
}: {
  matchingProductIds: Set<string> | null;
}) {
  const { po } = usePo();
  const { data, error, reload } = useApi(`recap-buyer:${po.id}`, () =>
    getRecapByBuyer(po.id),
  );
  const [search, setSearch] = useState("");
  if (error)
    return (
      <LoadError error={error} title="Rekap gagal dimuat" onRetry={reload} />
    );
  if (!data) return <ListSkeleton />;

  const q = search.trim().toLowerCase();
  const buyers = data
    .filter((b) => !q || b.buyerName.toLowerCase().includes(q))
    .map((b) =>
      matchingProductIds
        ? {
            ...b,
            items: b.items.filter((item) =>
              matchingProductIds.has(item.productId),
            ),
          }
        : b,
    )
    .filter((b) => !matchingProductIds || b.items.length > 0);
  return (
    <section className="md:bg-card md:shadow-card flex flex-col gap-3 md:gap-0 md:overflow-hidden md:rounded-xl md:border">
      <div className="relative md:m-4.5 md:w-84">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2" />
        <Input
          type="search"
          value={search}
          placeholder="Cari nama"
          aria-label="Cari nama"
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-full pl-10.5 md:h-11"
        />
      </div>
      {!buyers.length ? (
        <p className="text-body-sm text-foreground-secondary py-10 text-center md:border-t">
          {data.length ? "Tidak ada nama yang cocok." : "Belum ada pesanan."}
        </p>
      ) : (
        <>
          <table className="hidden w-full md:table">
            <thead className="bg-muted text-caption text-foreground-secondary text-left font-bold tracking-[0.06em] uppercase">
              <tr>
                <th className="py-3 pl-4.5 font-bold">Nama</th>
                <th className="py-3 font-bold">Bidang</th>
                <th className="py-3 pr-4.5 font-bold">Pesanan</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {buyers.map((b) => (
                <tr key={b.orderId}>
                  <td className="text-body py-3.5 pl-4.5 font-bold">
                    {b.buyerName}
                  </td>
                  <td className="text-body-sm text-foreground-secondary py-3.5">
                    {b.subsectionName}
                  </td>
                  <td className="text-body-sm py-3.5 pr-4.5">
                    {itemsText(b.items)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="flex flex-col gap-2.5 md:hidden">
            {buyers.map((b) => (
              <li
                key={b.orderId}
                className="bg-card shadow-card flex flex-col gap-1 rounded-xl border p-3.5"
              >
                <p className="text-body-lg font-extrabold">{b.buyerName}</p>
                <p className="text-label text-foreground-secondary">
                  {b.subsectionName}
                </p>
                <p className="text-body-sm">{itemsText(b.items)}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Hi-fi 31: layar hasil setelah pesanan dikirim ke vendor (versi Sprint 1). */
function SentResult({
  vo,
  at,
  hasOther,
  onClose,
}: {
  vo: VendorOrder;
  at: string;
  hasOther: boolean;
  onClose: () => void;
}) {
  const { po } = usePo();
  const proof = vo.paymentScheme === "DP_50" ? "bukti DP" : "bukti bayar";
  return (
    <div className="bg-background md:bg-foreground/50 fixed inset-0 z-50 flex flex-col md:items-center md:justify-center md:p-8">
      <div
        role="dialog"
        aria-modal
        aria-labelledby="sent-title"
        className="md:bg-card md:shadow-dialog flex flex-1 flex-col justify-center gap-4 overflow-y-auto px-4 py-6 md:w-108 md:flex-none md:rounded-2xl md:p-7"
      >
        <span className="bg-primary text-primary-foreground md:bg-accent md:text-primary flex size-13 items-center justify-center rounded-lg md:size-12 md:rounded-full">
          <CheckIcon className="size-6" strokeWidth={3} />
        </span>
        <h2 id="sent-title" className="text-h2 md:text-h4">
          Terkirim ke {vo.vendorName}
        </h2>
        <dl className="bg-card md:bg-muted text-body-sm flex flex-col gap-2 rounded-xl border p-3.5 md:border-0">
          {vo.items.map((i) => (
            <div key={i.productName} className="flex justify-between gap-3">
              <dt className="text-foreground-secondary">{i.productName}</dt>
              <dd className="font-bold">{i.qty} pcs</dd>
            </div>
          ))}
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-secondary">Rincian ukuran</dt>
            <dd className="font-bold">✓ Terunduh</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-secondary capitalize">{proof}</dt>
            <dd className="font-bold">{rupiah(vo.payNowAmount)} ✓</dd>
          </div>
        </dl>
        <p className="text-label text-foreground-secondary">
          Kirim file rincian ukuran yang baru terunduh ke {vo.vendorName} lewat
          chat.
        </p>
        {/* Sprint 1: langkah "Menunggu vendor konfirmasi DP" belum ada. */}
        <ol className="bg-card flex flex-col gap-3 rounded-xl border p-3.5 md:border-0 md:p-0">
          <li className="flex gap-3">
            <span className="bg-foreground text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full">
              <CheckIcon className="size-3.5" strokeWidth={3} />
            </span>
            <div>
              <p className="text-body-sm font-bold">
                Pesanan dan {proof} terkirim
              </p>
              <p className="text-caption text-foreground-secondary">
                {shortDateTime(at)}
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="border-input bg-card size-6 shrink-0 rounded-full border-2" />
            <p className="text-body-sm text-foreground-secondary">
              Produksi mulai
            </p>
          </li>
        </ol>
        <div className="bg-card flex gap-2.5 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:border-t max-md:px-4 max-md:pt-3 max-md:pb-4 md:border-t md:pt-4">
          <Button
            variant="outline"
            size="lg"
            onClick={onClose}
            className="flex-1"
          >
            {hasOther ? "Kirim ke vendor lain" : "Tutup"}
          </Button>
          {/* Halaman Produksi baru berupa tempat (isi menyusul di Sprint 2). */}
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href={`/dashboard/po/${po.id}/produksi`} />}
            className="flex-1"
          >
            Pantau produksi →
          </Button>
        </div>
      </div>
    </div>
  );
}
