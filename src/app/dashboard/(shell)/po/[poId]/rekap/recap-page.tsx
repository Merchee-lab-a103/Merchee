"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MailIcon, SearchIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { LoadError } from "@/components/load-failed";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getOrdersSummary,
  getRecapByBuyer,
  getRecapByProduct,
  recapExportUrl,
} from "@/lib/api/endpoints";
import type { RecapBuyer, RecapProduct } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { usePaymentReminders } from "../use-payment-reminders";
import { cn } from "@/lib/utils";

import { ClosedHeader } from "../closed-header";
import { ListSkeleton, usePo } from "../po-context";
import {
  PackageRecapList,
  productSources,
  recapFromLines,
  summarizePackages,
} from "./package-recap";
import { ProductRecapList } from "./product-recap";

type Tab = "product" | "subsection" | "buyer";
const tabs: { key: Tab; label: string }[] = [
  { key: "product", label: "Per barang" },
  { key: "subsection", label: "Per bidang" },
  { key: "buyer", label: "Per orang" },
];
const NO_VENDOR = "Vendor belum diisi";

/** Tahap 3 "Rekap" (hi-fi 30). */
export function RecapPage() {
  const { po } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;

  const summary = useApi(`orders-summary:${po.id}`, () =>
    getOrdersSummary(po.id),
  );
  const unpaid = summary.data?.counts.UNPAID ?? 0;
  const pending = summary.data?.counts.PENDING_VERIFICATION ?? 0;
  const reminder = usePaymentReminders(po.id, unpaid);
  const byProduct = useApi(`recap-product:${po.id}`, () =>
    getRecapByProduct(po.id),
  );
  // Data per orang dipakai di ketiga tab: rekap paket, asal barang, dan per bidang.
  const byBuyer = useApi(`recap-buyer:${po.id}`, () => getRecapByBuyer(po.id));
  const [tab, setTab] = useState<Tab>("product");
  const [vendor, setVendor] = useState<string | null>(null);

  // Halaman ini untuk PO yang sudah ditutup.
  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  const nextButton = (className?: string) => (
    <Button
      size="lg"
      nativeButton={false}
      render={<Link href={`${base}/bayar-vendor`} />}
      className={className}
    >
      Lanjut ke bayar vendor →
    </Button>
  );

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

  const products = byProduct.data ?? [];
  const vendorChips = countByVendor(products);
  const filter = (list: RecapProduct[]) =>
    vendor ? list.filter((p) => recapVendorKey(p) === vendor) : list;
  const matchingProductIds = vendor
    ? new Set(filter(products).map((p) => p.productId))
    : null;
  const loadError = byProduct.error ?? byBuyer.error;
  const packages = byBuyer.data ? summarizePackages(byBuyer.data) : [];

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <ClosedHeader
        phase={3}
        meta={
          summary.data &&
          `${summary.data.counts.ALL} pesanan · ${summary.data.counts.PAID} lunas`
        }
        actions={
          <>
            {exportButton}
            {nextButton("md:h-12")}
          </>
        }
        menu={
          <>
            {exportButton}
            <Button
              variant="outline"
              size="lg"
              nativeButton={false}
              render={<Link href={`${base}/pesanan`} />}
            >
              Lihat pesanan &amp; bayar
            </Button>
          </>
        }
      />

      {po.status === "CLOSED" && (unpaid > 0 || pending > 0) && (
        <Banner
          unpaid={unpaid}
          pending={pending}
          canRemind={reminder.canRemind}
          onRemind={() => void reminder.remind()}
          deliverySummary={reminder.deliverySummary}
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

      <div className="min-w-0">
        {loadError ? (
          <LoadError
            error={loadError}
            title="Rekap gagal dimuat"
            onRetry={() => {
              byProduct.reload();
              byBuyer.reload();
            }}
          />
        ) : !byProduct.data || !byBuyer.data ? (
          <ListSkeleton />
        ) : tab === "product" ? (
          <div className="flex flex-col gap-5">
            <Group title="Paket" hidden={!packages.length}>
              <PackageRecapList packages={packages} />
            </Group>
            <Group
              title="Total barang untuk vendor"
              note="Sudah termasuk barang di dalam paket."
              hidden={!packages.length}
            >
              <ProductRecapList
                products={filter(products)}
                sources={productSources(byBuyer.data)}
              />
            </Group>
          </div>
        ) : tab === "subsection" ? (
          <SubsectionTab
            buyers={byBuyer.data}
            catalog={products}
            filter={filter}
          />
        ) : (
          <BuyerTab
            buyers={byBuyer.data}
            matchingProductIds={matchingProductIds}
          />
        )}
      </div>

      <BottomBar>{nextButton("w-full")}</BottomBar>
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

function Banner({
  unpaid,
  pending,
  canRemind,
  onRemind,
  deliverySummary,
}: {
  unpaid: number;
  pending: number;
  canRemind: boolean;
  onRemind: () => void;
  deliverySummary: string;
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
        {deliverySummary && (
          <p role="status" className="text-label">
            {deliverySummary}
          </p>
        )}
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

/** Judul bagian di dalam tab; tanpa judul kalau `hidden` (hanya satu bagian). */
function Group({
  title,
  note,
  hidden = false,
  children,
}: {
  title: string;
  note?: string;
  hidden?: boolean;
  children: ReactNode;
}) {
  if (hidden) return children;
  return (
    <section className="flex flex-col gap-2.5">
      <div>
        <h3 className="text-h6">{title}</h3>
        {note && <p className="text-label text-foreground-secondary">{note}</p>}
      </div>
      {children}
    </section>
  );
}

const NO_SUBSECTION = "Tanpa bidang";

/**
 * Tab Per bidang: tiap bidang menampilkan jumlah bungkus paket dan barang yang
 * dibeli satuan, jadi saat membagi jelas mana yang sudah terbungkus.
 */
function SubsectionTab({
  buyers,
  catalog,
  filter,
}: {
  buyers: RecapBuyer[];
  catalog: RecapProduct[];
  filter: (list: RecapProduct[]) => RecapProduct[];
}) {
  const groups = new Map<string, RecapBuyer[]>();
  for (const b of buyers)
    groups.set(b.subsectionName, [...(groups.get(b.subsectionName) ?? []), b]);
  const names = [...groups.keys()].sort((a, b) =>
    a === NO_SUBSECTION
      ? 1
      : b === NO_SUBSECTION
        ? -1
        : a.localeCompare(b, "id"),
  );
  if (!names.length)
    return (
      <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border py-10 text-center">
        Belum ada pesanan.
      </p>
    );
  return (
    <div className="flex flex-col gap-7">
      {names.map((name) => {
        const members = groups.get(name)!;
        const packages = summarizePackages(members);
        const singles = filter(
          recapFromLines(
            members.flatMap((m) => m.items.filter((i) => !i.packageName)),
            catalog,
          ),
        );
        return (
          <section key={name} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b pb-2">
              <h3 className="text-h5">{name}</h3>
              <span className="text-label text-foreground-secondary">
                {members.length} orang
                {packages.map((p) => ` · ${p.count} ${p.name}`).join("")}
              </span>
            </div>
            {packages.length > 0 && (
              <Group title="Paket" hidden={!singles.length}>
                <PackageRecapList packages={packages} />
              </Group>
            )}
            {singles.length > 0 && (
              <Group title="Beli satuan" hidden={!packages.length}>
                <ProductRecapList products={singles} />
              </Group>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** "**Paket Staff**: Kaos (L, Pendek), Tumbler (Hitam)" lalu "**Satuan**: 2 Sticker" di baris berikutnya. */
function ItemsText({ items }: { items: RecapBuyer["items"] }) {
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
  // Paket dan beli satuan di baris terpisah supaya jelas batasnya.
  return (
    <>
      {[...packages].map(([name, list]) => (
        <span key={name} className="block">
          <b className="font-extrabold">{name}</b>: {list.join(", ")}
        </span>
      ))}
      {single.length > 0 && (
        <span className="block">
          {packages.size > 0 && <b className="font-extrabold">Satuan: </b>}
          {single.join(", ")}
        </span>
      )}
    </>
  );
}

function BuyerTab({
  buyers: data,
  matchingProductIds,
}: {
  buyers: RecapBuyer[];
  matchingProductIds: Set<string> | null;
}) {
  const [search, setSearch] = useState("");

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
                    <ItemsText items={b.items} />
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
                <p className="text-body-sm">
                  <ItemsText items={b.items} />
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
