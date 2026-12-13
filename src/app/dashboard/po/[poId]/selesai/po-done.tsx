"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CheckIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { ExportReportDialog } from "@/components/export-report-dialog";
import { LoadError } from "@/components/load-failed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VendorReviewPrompt } from "@/components/vendor-review";
import { getDistribution, getFinance, getPo } from "@/lib/api/endpoints";
import { useApi } from "@/lib/api/use-api";
import { rupiah, shortDate } from "@/lib/format";

const DAY = 24 * 60 * 60 * 1000;

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Layar "{nama PO} selesai" (hi-fi 41). Datanya diambil sendiri supaya tetap benar
 * saat dibuka ulang (ringkasan dari `complete` hanya dikirim sekali).
 */
export function PoDone() {
  const { poId } = useParams<{ poId: string }>();
  const router = useRouter();
  const { data, error, reload } = useApi(`po-done:${poId}`, async () => {
    const [po, finance, distribution] = await Promise.all([
      getPo(poId),
      getFinance(poId),
      getDistribution(poId),
    ]);
    return { po, finance, distribution };
  });
  const [exporting, setExporting] = useState(false);
  const status = data?.po.status;

  // Hanya PO yang sudah Selesai; yang lain dikembalikan ke tahapnya.
  useEffect(() => {
    const step = {
      DRAFT: "barang",
      OPEN: "pesanan",
      CLOSED: "keuangan",
    } as const;
    if (status && status !== "COMPLETED")
      router.replace(`/dashboard/po/${poId}/${step[status]}`);
  }, [status, poId, router]);

  let body: ReactNode;
  if (error)
    body = (
      <LoadError
        error={error}
        title="Ringkasan gagal dimuat"
        onRetry={reload}
      />
    );
  else if (!data) body = <Skeleton className="h-90 rounded-3xl" />;
  else {
    const { po, finance, distribution } = data;
    const finishedAt = po.completedAt ?? new Date().toISOString();
    const startedAt = po.publishedAt ?? po.createdAt;
    const days = Math.max(
      1,
      Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / DAY),
    );
    // Kalimat pertama hanya ditulis kalau memang benar.
    const facts = [
      distribution.claimedMembers >= distribution.totalMembers &&
        "semua paket sudah diambil",
      finance.cashOutDetails.every((v) => v.status === "PAID") &&
        "semua vendor sudah lunas",
    ].filter(Boolean);

    body = (
      <section className="md:bg-card md:shadow-card-raised flex flex-col gap-4 md:gap-6 md:rounded-3xl md:p-11">
        <span className="bg-primary text-primary-foreground flex size-13 items-center justify-center rounded-xl md:hidden">
          <CheckIcon className="size-7" strokeWidth={3} />
        </span>
        <Badge className="bg-foreground text-primary-foreground hidden self-start md:inline-flex">
          Selesai · {shortDate(finishedAt, true)}
        </Badge>
        <div className="flex flex-col gap-2">
          <h1 className="text-h2 md:text-page">
            {po.title} <span className="text-primary">selesai</span>
          </h1>
          <p className="text-body-lg md:text-body text-foreground-secondary">
            {facts.length > 0 && `${capitalize(facts.join(" dan "))}. `}
            Halaman PO ini sekarang hanya bisa dibaca.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4">
          <div className="max-md:bg-foreground md:from-primary text-primary-foreground col-span-2 flex flex-col gap-1 rounded-2xl p-5 md:col-span-1 md:bg-linear-135 md:to-[#1f43c4] md:px-5 md:py-4.5">
            <span className="text-label opacity-90">Keuntungan</span>
            <span className="text-h2 md:text-h3">
              {finance.netProfit === null ? "–" : rupiah(finance.netProfit)}
            </span>
          </div>
          <Stat label="Pesanan">
            {finance.totalOrders}
            {/* PO umum tidak punya bidang. */}
            {po.targetType === "STAFF" && (
              <span className="text-label text-foreground-secondary font-semibold max-md:block md:ml-1.5">
                <span className="hidden md:inline">· </span>
                {finance.totalSubsections} bidang
              </span>
            )}
          </Stat>
          <Stat label="Dari buka sampai selesai">{days} hari</Stat>
        </div>
        <div className="flex flex-col gap-2.5 md:flex-row">
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href="/dashboard" />}
            className="hidden md:inline-flex md:h-11"
          >
            Kembali ke PO saya
          </Button>
          <Button
            variant="outline"
            size="lg"
            onClick={() => setExporting(true)}
            className="md:h-11"
          >
            Export laporan keuangan
          </Button>
          {/* Buka form Buat PO baru yang sudah terisi dari PO ini. */}
          <Button
            variant="outline"
            size="lg"
            nativeButton={false}
            render={<Link href={`/dashboard/po/baru?dari=${poId}`} />}
            className="md:h-11"
          >
            Buat PO baru dari yang ini
          </Button>
        </div>
        <VendorReviewPrompt poId={poId} />
        <ExportReportDialog
          poId={poId}
          finance={finance}
          orderCount={finance.totalOrders}
          open={exporting}
          onOpenChange={setExporting}
        />
      </section>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[linear-gradient(180deg,#C9D8FF_0%,#E6EDFF_38%,var(--background)_72%)] px-4 pt-5 pb-28 md:items-center md:px-8 md:pt-7 md:pb-16">
      <div className="flex w-full flex-col gap-10 md:max-w-220">
        <header className="flex items-center gap-2.5">
          <Image
            src="/logo.svg"
            alt=""
            width={32}
            height={32}
            className="rounded-sm"
          />
          <span className="text-[20px] font-extrabold tracking-[-0.02em]">
            Merchee
          </span>
        </header>
        {body}
      </div>
      <BottomBar>
        <Button
          size="lg"
          nativeButton={false}
          render={<Link href="/dashboard" />}
          className="w-full"
        >
          Kembali ke PO saya
        </Button>
      </BottomBar>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-card flex flex-col gap-1 rounded-2xl border p-4 md:px-5 md:py-4.5">
      <span className="text-label text-foreground-secondary">{label}</span>
      <span className="text-h4 md:text-h3">{children}</span>
    </div>
  );
}
