"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { ExportReportDialog } from "@/components/export-report-dialog";
import { ImageViewer } from "@/components/image-viewer";
import { LoadError } from "@/components/load-failed";
import {
  canOpenPhase,
  phasePath,
  PhaseSteps,
  poPhase,
} from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { VendorReviewPrompt } from "@/components/vendor-review";
import { getDistribution, getFinance } from "@/lib/api/endpoints";
import type { Finance } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { isImageFile } from "@/lib/files";
import { rupiah, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { ListSkeleton, usePo } from "../po-context";
import { CompletePoDialog } from "./complete-dialog";
import { MissingCosts } from "./missing-costs";

/** Tahap 6 "Keuangan" (hi-fi 36). Hanya menampilkan; bukti diunggah di tahap sebelumnya. */
export function FinancePage() {
  const { po } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;
  const done = po.status === "COMPLETED";
  const finance = useApi(`finance:${po.id}`, () => getFinance(po.id));
  const distribution = useApi(`distribution:${po.id}`, () =>
    getDistribution(po.id),
  );
  const [exporting, setExporting] = useState(false);
  const [completing, setCompleting] = useState(false);

  // Dibuka lewat URL sebelum waktunya: ke tahap yang sedang berjalan.
  // PO staff baru boleh ke sini setelah semua bidang selesai.
  const allowed = canOpenPhase(po, 7);
  const phase = poPhase(po);
  useEffect(() => {
    if (!allowed) router.replace(phasePath(po.id, phase));
  }, [allowed, phase, po.id, router]);

  const picked = distribution.data && (
    <span>
      {distribution.data.claimedMembers} / {distribution.data.totalMembers}{" "}
      paket diambil
    </span>
  );
  const actions = (className?: string) => (
    <>
      <Button
        variant="outline"
        size="lg"
        disabled={!finance.data}
        onClick={() => setExporting(true)}
        className={className}
      >
        Export laporan
      </Button>
      {done ? (
        <Button
          size="lg"
          nativeButton={false}
          render={<Link href={`${base}/selesai`} />}
          className={className}
        >
          Lihat ringkasan
        </Button>
      ) : (
        <Button
          size="lg"
          disabled={!finance.data}
          onClick={() => setCompleting(true)}
          className={className}
        >
          Selesaikan PO
        </Button>
      )}
    </>
  );

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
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
              <Badge className="bg-foreground text-primary-foreground max-md:bg-accent max-md:text-accent-foreground">
                {done ? "Selesai" : "Pembagian selesai"}
              </Badge>
              {po.distributionDate && (
                <span className="hidden md:inline">
                  {shortDate(po.distributionDate)} ·
                </span>
              )}
              {picked}
            </p>
          </div>
          <div className="hidden shrink-0 gap-2.5 md:flex">
            {actions("md:h-12")}
          </div>
        </div>
        <PhaseSteps current={7} po={po} className="md:hidden" />
        <PhaseSteps current={7} large po={po} className="hidden md:flex" />
      </header>

      {/* Ulasan yang dilewati saat menyelesaikan PO bisa diberikan di sini. */}
      {done && <VendorReviewPrompt poId={po.id} />}

      {finance.error ? (
        <LoadError
          error={finance.error}
          title="Keuangan gagal dimuat"
          onRetry={finance.reload}
        />
      ) : !finance.data ? (
        <ListSkeleton />
      ) : (
        <>
          <Totals finance={finance.data} />
          {finance.data.missingCosts.length > 0 && (
            <MissingCosts
              products={finance.data.missingCosts}
              onSaved={finance.reload}
            />
          )}
          <div className="flex flex-col gap-3.5 md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-start md:gap-5">
            <CashIn finance={finance.data} />
            <VendorPayments finance={finance.data} />
          </div>
          <ExportReportDialog
            poId={po.id}
            finance={finance.data}
            orderCount={finance.data.totalOrders}
            open={exporting}
            onOpenChange={setExporting}
          />
          {!done && (
            <CompletePoDialog
              open={completing}
              onOpenChange={setCompleting}
              finance={finance.data}
              onStale={finance.reload}
            />
          )}
        </>
      )}

      <BottomBar>{actions("flex-1")}</BottomBar>
    </div>
  );
}

function Totals({ finance }: { finance: Finance }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[minmax(0,1.7fr)_1fr_1fr] md:gap-4">
      <div className="max-md:bg-foreground md:bg-primary text-primary-foreground shadow-card-raised col-span-2 flex flex-col gap-1 rounded-2xl p-5 md:col-span-1 md:p-7">
        <span className="text-body-sm font-semibold opacity-90">
          Keuntungan
        </span>
        <span className="text-[32px] leading-tight font-extrabold tracking-[-0.03em] md:text-[60px]">
          {money(finance.netProfit)}
        </span>
      </div>
      <Amount label="Uang masuk" value={finance.totalCashIn} />
      <Amount label="Bayar vendor" value={finance.totalCashOut} />
    </div>
  );
}

/** Bayar vendor dan sisa kas `null` selama ada barang tanpa modal. */
const money = (value: number | null) => (value === null ? "–" : rupiah(value));

function Amount({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="bg-card shadow-card flex flex-col gap-1 rounded-xl border p-3.5 md:self-start md:p-6">
      <span className="text-body-sm text-foreground-secondary font-semibold">
        {label}
      </span>
      <span className="text-h6 md:text-h3">{money(value)}</span>
    </div>
  );
}

/** Kartu tabel: judul, baris kolom (desktop), isi, dan baris total. */
function TableCard({
  title,
  columns,
  grid,
  total,
  children,
}: {
  title: string;
  columns: string[];
  grid: string;
  total: number | null;
  children: ReactNode;
}) {
  return (
    <section className="bg-card shadow-card flex flex-col overflow-hidden rounded-2xl border">
      <h2 className="text-h6 md:text-h4 px-4 pt-4 pb-2 md:px-5.5 md:py-5">
        {title}
      </h2>
      <div
        className={cn(
          "bg-muted text-caption text-foreground-secondary hidden gap-3 px-5.5 py-3 font-bold tracking-[0.06em] uppercase md:grid",
          grid,
        )}
      >
        {columns.map((c, i) => (
          <span key={c} className={cn(i > 0 && "text-right")}>
            {c}
          </span>
        ))}
      </div>
      <ul className="divide-y px-4 md:px-5.5">{children}</ul>
      <div className="border-foreground mx-4 flex justify-between border-t-2 py-4 md:mx-0 md:px-5.5 md:py-6">
        <span className="text-body font-extrabold">Total</span>
        <span className="text-body font-extrabold">{money(total)}</span>
      </div>
    </section>
  );
}

function CashIn({ finance }: { finance: Finance }) {
  const grid = "md:grid-cols-[minmax(0,1fr)_9rem_8rem]";
  return (
    <TableCard
      title="Uang masuk"
      columns={["Produk", "Terjual", "Total"]}
      grid={grid}
      total={finance.totalCashIn}
    >
      {finance.cashInDetails.map((item) => {
        const sold = `${item.soldQty} × ${rupiah(item.unitPrice)}`;
        return (
          <li
            key={item.itemName}
            className={cn("flex items-center gap-3 py-3 md:grid", grid)}
          >
            <div className="min-w-0 flex-1">
              <p className="text-body font-bold">{item.itemName}</p>
              <p className="text-label text-foreground-secondary md:hidden">
                {sold}
              </p>
            </div>
            <span className="text-body-sm text-foreground-secondary hidden text-right md:block">
              {sold}
            </span>
            <span className="text-body text-right font-extrabold">
              {rupiah(item.total)}
            </span>
          </li>
        );
      })}
    </TableCard>
  );
}

function VendorPayments({ finance }: { finance: Finance }) {
  const grid = "md:grid-cols-[minmax(0,1fr)_8rem_8rem_3.5rem]";
  return (
    <TableCard
      title="Bayar vendor"
      columns={["Vendor", "Total", "Status", "Bukti"]}
      grid={grid}
      total={finance.totalCashOut}
    >
      {finance.cashOutDetails.map((v) => {
        const paid = v.status === "PAID";
        const unrecorded = v.status === "UNRECORDED";
        const status = paid ? (
          <Badge variant="info">
            <CheckIcon strokeWidth={3} />
            Lunas
          </Badge>
        ) : (
          <Badge variant={unrecorded ? "outline" : "warning"}>
            {unrecorded ? "Belum dikirim" : "Belum lunas"}
          </Badge>
        );
        const proof = !v.proofUrl ? (
          <span className="text-foreground-secondary">–</span>
        ) : isImageFile(v.proofUrl) ? (
          <ImageViewer
            src={v.proofUrl}
            alt={`Bukti bayar ${v.vendorName}`}
            label="Bukti"
          />
        ) : (
          <a
            href={v.proofUrl}
            target="_blank"
            rel="noreferrer"
            className="text-body-sm text-primary font-bold hover:underline"
          >
            Bukti
          </a>
        );
        return (
          <li
            key={v.vendorOrderId ?? v.vendorName}
            className={cn(
              "flex items-start gap-3 py-3 md:grid md:items-center",
              grid,
            )}
          >
            <div className="min-w-0 flex-1">
              <p className="text-body font-bold">{v.vendorName}</p>
              <p className="text-label text-foreground-secondary">
                {v.itemsSummary}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 md:contents">
              <span className="text-body text-right font-extrabold">
                {rupiah(v.total)}
              </span>
              <span className="flex items-center gap-2 md:contents">
                <span className="md:justify-self-end">{status}</span>
                <span className="md:justify-self-end">{proof}</span>
              </span>
            </div>
          </li>
        );
      })}
    </TableCard>
  );
}
