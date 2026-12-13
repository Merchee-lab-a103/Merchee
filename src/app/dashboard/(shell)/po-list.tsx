"use client";

import { useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CopyIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { LoadError } from "@/components/load-failed";
import {
  PhaseSteps,
  phasePath,
  phases,
  poPhase,
} from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { listPos } from "@/lib/api/endpoints";
import type { PoListItem, PoStatus, PoTargetType } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { useMe } from "@/lib/api/use-me";
import { cn } from "@/lib/utils";

import { resumeStep } from "./po/[poId]/(wizard)/wizard-header";

const NEW_PO = "/dashboard/po/baru";

const statusBadge: Record<
  PoStatus,
  { label: string; variant: "outline" | "default" | "secondary" | "info" }
> = {
  DRAFT: { label: "Draf", variant: "outline" },
  OPEN: { label: "Dibuka", variant: "default" },
  CLOSED: { label: "Ditutup", variant: "secondary" },
  COMPLETED: { label: "Selesai", variant: "info" },
};

/** Filter jenis PO: staff (per bidang lewat HR) atau umum (ambil sendiri). */
const targetFilters: { value: PoTargetType | null; label: string }[] = [
  { value: null, label: "Semua" },
  { value: "STAFF", label: "Staff" },
  { value: "GENERAL", label: "Umum" },
];

const shortDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Jakarta",
});

export function PoList() {
  const { data: me } = useMe();
  const { data: pos, error, reload } = useApi("pos", listPos);
  const org = me?.organizations[0]?.name;
  const [target, setTarget] = useState<PoTargetType | null>(null);
  const shown = pos?.filter((po) => !target || po.targetType === target) ?? [];

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-7 md:pb-0">
      <header className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-h1-mobile md:text-page">PO saya</h1>
          {org && (
            <p className="text-body text-foreground-secondary hidden md:block">
              {org}
            </p>
          )}
        </div>
        <Button
          nativeButton={false}
          render={<Link href={NEW_PO} />}
          className="hidden px-6 md:inline-flex"
        >
          Buat PO baru
        </Button>
      </header>

      {error ? (
        <LoadError error={error} title="PO gagal dimuat" onRetry={reload} />
      ) : !pos ? (
        <div className="grid gap-3.5 md:grid-cols-2 md:gap-5">
          <Skeleton className="h-52.5 rounded-xl md:h-61" />
          <Skeleton className="h-52.5 rounded-xl md:h-61" />
        </div>
      ) : pos.length === 0 ? (
        <EmptyCard />
      ) : (
        <>
          <div
            role="group"
            aria-label="Jenis PO"
            className="-mt-1 flex gap-2 overflow-x-auto md:-mt-3"
          >
            {targetFilters.map((f) => {
              const count = f.value
                ? pos.filter((po) => po.targetType === f.value).length
                : pos.length;
              return (
                <button
                  key={f.label}
                  type="button"
                  aria-pressed={f.value === target}
                  onClick={() => setTarget(f.value)}
                  className={cn(
                    "text-body-sm focus-visible:ring-ring flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 font-bold outline-none focus-visible:ring-4 md:h-11",
                    f.value === target
                      ? "bg-foreground text-primary-foreground border-foreground"
                      : "bg-card hover:bg-muted",
                  )}
                >
                  {f.label}
                  <span
                    className={cn(
                      "text-label font-semibold",
                      f.value === target
                        ? "opacity-70"
                        : "text-foreground-secondary",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          {shown.length ? (
            <div className="grid gap-3.5 md:grid-cols-2 md:gap-5">
              {shown.map((po) => (
                <PoCard key={po.id} po={po} />
              ))}
            </div>
          ) : (
            <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border p-6 text-center">
              Belum ada PO {target === "GENERAL" ? "umum" : "staff"}.
            </p>
          )}
        </>
      )}

      <BottomBar>
        <Button
          size="lg"
          nativeButton={false}
          render={<Link href={NEW_PO} />}
          className="w-full"
        >
          + Buat PO baru
        </Button>
      </BottomBar>
    </div>
  );
}

const emptySteps = [
  "Isi barang & paket",
  "Isi bidang & rekening",
  "Bagikan link ke grup",
];

function EmptyCard() {
  return (
    <Card className="md:shadow-card-raised gap-4 p-5 md:w-190 md:gap-6 md:rounded-2xl md:p-10">
      <h2 className="text-[20px] font-extrabold tracking-[-0.02em] md:text-[30px] md:tracking-[-0.03em]">
        Belum ada PO
      </h2>
      <ol className="flex flex-col gap-1 md:flex-row md:gap-0">
        {emptySteps.map((label, i) => {
          const last = i === emptySteps.length - 1;
          return (
            <li
              key={label}
              className={cn(
                "flex gap-3 md:flex-col md:gap-2.5",
                !last && "md:flex-1",
              )}
            >
              <div className="flex flex-col items-center gap-1 md:flex-row md:gap-2">
                <span
                  className={cn(
                    "bg-accent text-accent-foreground text-label flex size-7 shrink-0 items-center justify-center rounded-full font-extrabold",
                    "md:text-body-sm md:size-8",
                    i === 0
                      ? "md:bg-primary md:text-primary-foreground"
                      : "md:border-input md:text-foreground-secondary md:bg-card md:border",
                  )}
                >
                  {i + 1}
                </span>
                {!last && (
                  <span className="bg-border md:bg-input h-3 w-0.5 md:h-0.5 md:w-auto md:flex-1" />
                )}
              </div>
              <span
                className={cn(
                  "text-body-lg md:text-body leading-7 font-bold md:font-extrabold",
                  !last && "pb-3 md:pb-0",
                )}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function PoCard({ po }: { po: PoListItem }) {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const draft = po.status === "DRAFT";
  const badge = statusBadge[po.status];
  const phase = poPhase(po);
  const stats = draft
    ? [
        { value: po.stats.productCount, label: "barang" },
        { value: po.stats.packageCount, label: "paket" },
      ]
    : // Jumlah "bukti perlu dicek" belum ada di API.
      [{ value: po.stats.totalOrders, label: "pesanan" }];
  // Klik = tahap yang sedang berjalan. Draf: langkah wizard pertama yang belum
  // beres. Selainnya: halaman fase yang sedang berjalan (Selesai: Keuangan).
  const base = `/dashboard/po/${po.id}`;
  const href = phasePath(po.id, phase);

  async function openDraft(e: MouseEvent) {
    // Buka di tab baru (Ctrl/Cmd/Shift/klik tengah) tetap pakai href biasa.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (opening) return;
    setOpening(true);
    try {
      router.push(`${base}/${await resumeStep(po.id)}`);
    } catch {
      router.push(href);
    }
  }

  // Seluruh kartu bisa diklik lewat link judul yang direntangkan (after:inset-0),
  // supaya tombol lain di kartu (Duplikat) tidak berada di dalam link.
  return (
    <Card
      className={cn(
        "group/po has-[[data-card-link]:focus-visible]:ring-ring hover:border-primary hover:shadow-card-raised relative h-full gap-3.5 p-4.75 transition-[border-color,box-shadow] has-[[data-card-link]:focus-visible]:ring-4 md:gap-4.5 md:p-5.75",
        opening && "cursor-progress",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[18px] leading-[1.2] font-extrabold tracking-[-0.02em] md:text-[20px]">
          <Link
            href={href}
            data-card-link
            onClick={draft ? openDraft : undefined}
            aria-busy={opening || undefined}
            className="outline-none after:absolute after:inset-0 after:rounded-xl"
          >
            {po.title}
          </Link>
        </h2>
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </div>

      <dl className="flex gap-5.5 md:gap-6">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col-reverse md:gap-0.5">
            <dt className="text-label text-muted-foreground">{s.label}</dt>
            <dd className="text-[26px] font-extrabold tracking-[-0.02em] md:text-[30px]">
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-2 border-t border-[#e8eefb] pt-3.75 md:gap-2.5 md:pt-4.25">
        <div className="text-label flex justify-between gap-3 font-bold">
          <span>{phases[phase - 1]}</span>
          {draft ? (
            <span className="text-foreground-secondary md:text-accent-foreground">
              Lanjutkan →
            </span>
          ) : po.status === "OPEN" && po.orderDeadline ? (
            <span className="text-foreground-secondary md:text-foreground">
              Tutup {shortDate.format(new Date(po.orderDeadline))}
            </span>
          ) : po.status === "COMPLETED" ? (
            // Di atas link kartu (z-10): buka form PO baru yang terisi dari PO ini.
            <Link
              href={`/dashboard/po/baru?dari=${po.id}`}
              className="text-accent-foreground focus-visible:ring-ring relative z-10 inline-flex items-center gap-1 rounded-sm outline-none hover:underline focus-visible:ring-4"
            >
              <CopyIcon className="size-3.5" />
              Duplikat PO
            </Link>
          ) : null}
        </div>
        <PhaseSteps current={phase} compact className="md:hidden" />
        <PhaseSteps current={phase} className="hidden md:flex" />
      </div>
    </Card>
  );
}
