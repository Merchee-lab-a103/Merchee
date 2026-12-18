"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckIcon,
  CircleAlertIcon,
  EllipsisIcon,
  LinkIcon,
  MessageCircleIcon,
} from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  ClaimCheckbox,
  ShowMore,
  useClaimToggle,
  useMemberPreview,
} from "@/components/claim-list";
import { LoadError } from "@/components/load-failed";
import { PhaseSteps } from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { copyText } from "@/lib/copy-text";
import {
  completeSubsection,
  distributionExportUrl,
  getDistribution,
  getDistributionDetail,
  setOrderClaim,
} from "@/lib/api/endpoints";
import type {
  DistributionMember,
  DistributionSubsection,
  PoDetail,
} from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { shortDate, waLink } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";

import { ListSkeleton, usePo } from "../po-context";
import { GeneralDistribution } from "./general-distribution";

/** Tahap 5 "Pembagian". Semuanya di satu halaman; jam tidak ditampilkan. */
export function DistributionPage() {
  const { po, reload: reloadPo } = usePo();
  const router = useRouter();
  const desktop = useIsDesktop();
  const base = `/dashboard/po/${po.id}`;
  const list = useApi(`distribution:${po.id}`, () => getDistribution(po.id));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** HP: kartu yang terbuka. `undefined` = kartu pertama. */
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  const staff = po.targetType !== "GENERAL";
  const subsections = list.data?.subsections ?? [];
  const selected =
    subsections.find((s) => s.id === selectedId) ?? subsections[0];
  const open = openId === undefined ? subsections[0]?.id : openId;
  const done = subsections.filter((s) => s.status === "COMPLETED").length;
  // Keuangan terbuka saat semua bidang selesai; tahapnya tidak mundur lagi.
  const left = staff && list.data ? subsections.length - done : 0;
  const financeOpen =
    !staff || po.status === "COMPLETED" || po.currentStep >= 6 || left === 0;
  const onChanged = (financeOpened: boolean) => {
    list.reload();
    if (!financeOpened) return;
    toast.add({
      title: "Semua bidang selesai. Keuangan terbuka.",
      type: "success",
    });
    reloadPo();
  };
  const reason = !financeOpen && list.data && (
    <p className="text-label text-foreground-secondary">{left} bidang lagi</p>
  );
  const next = (className?: string) => (
    <Button
      size="lg"
      nativeButton={!financeOpen}
      disabled={!financeOpen}
      render={financeOpen ? <Link href={`${base}/keuangan`} /> : undefined}
      className={className}
    >
      Lanjut ke keuangan →
    </Button>
  );

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-28 md:gap-5 md:pb-0">
      <Header
        summary={
          staff &&
          list.data && (
            <span>
              {done} dari {subsections.length} bidang selesai
              <span className="max-md:hidden">
                {" "}
                · {list.data.claimedMembers} dari {list.data.totalMembers} sudah
                diambil
              </span>
            </span>
          )
        }
        next={
          <div className="flex flex-col items-end gap-1.5">
            {next("md:h-12")}
            {reason}
          </div>
        }
      />

      {list.error ? (
        <LoadError
          error={list.error}
          title="Pembagian gagal dimuat"
          onRetry={list.reload}
        />
      ) : !list.data ? (
        <ListSkeleton />
      ) : !staff ? (
        <GeneralDistribution
          members={list.data.members ?? []}
          onChanged={list.reload}
        />
      ) : !subsections.length ? (
        <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border p-6 text-center">
          Belum ada bidang.
        </p>
      ) : desktop ? (
        <div className="grid grid-cols-[minmax(0,22.5rem)_minmax(0,35rem)] items-start gap-5">
          <ul className="flex flex-col gap-3">
            {subsections.map((s) => (
              <li key={s.id}>
                <SubsectionCard
                  subsection={s}
                  active={s.id === selected?.id}
                  onSelect={() => setSelectedId(s.id)}
                />
              </li>
            ))}
          </ul>
          {selected && (
            <section className="bg-card shadow-card sticky top-8 rounded-2xl border p-5">
              <SubsectionDetail
                key={selected.id}
                subsection={selected}
                onChanged={onChanged}
              />
            </section>
          )}
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {subsections.map((s) => (
            <li key={s.id}>
              {s.id === open ? (
                <section className="bg-card shadow-card rounded-2xl border p-4.5">
                  <SubsectionDetail
                    subsection={s}
                    onChanged={onChanged}
                    onCollapse={() => setOpenId(null)}
                  />
                </section>
              ) : (
                <SubsectionCard
                  subsection={s}
                  onSelect={() => setOpenId(s.id)}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <BottomBar className="flex-col gap-2">
        {reason && <div className="text-center">{reason}</div>}
        {next("w-full")}
      </BottomBar>
    </div>
  );
}

function Header({
  summary,
  next,
}: {
  /** PO staff: ringkasan bidang selesai dan anggota yang sudah mengambil. */
  summary?: ReactNode;
  next: ReactNode;
}) {
  const { po } = usePo();
  const [menuOpen, setMenuOpen] = useState(false);
  const when = [
    po.distributionDate && shortDate(po.distributionDate),
    po.distributionLocation,
  ]
    .filter(Boolean)
    .join(" · ");
  // Daftar pengambilan diunduh sebagai spreadsheet, seperti Rekap.
  const print = (
    <Button
      variant="outline"
      size="lg"
      nativeButton={false}
      render={<a href={distributionExportUrl(po.id)} download />}
      className="md:h-12"
    >
      Export daftar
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
            {summary ?? (when && <span>{when}</span>)}
          </p>
        </div>
        <div className="hidden shrink-0 items-start gap-2.5 md:flex">
          {print}
          {next}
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
              {print}
            </div>
          </DrawerContent>
        </Drawer>
      </div>
      <PhaseSteps current={6} po={po} className="md:hidden" />
      <PhaseSteps current={6} large po={po} className="hidden md:flex" />
    </header>
  );
}

/** "Kurang 1 kaos L panjang" kalau rinciannya ada, kalau tidak "Kurang 1". */
function shortageText(s: {
  shortageCount: number;
  shortages: DistributionSubsection["shortages"];
}) {
  return s.shortages.length
    ? s.shortages
        .map((x) => `${x.missingQty} ${x.productName.toLowerCase()}`)
        .join(", ")
    : String(s.shortageCount);
}

function StatusBadge({ subsection }: { subsection: DistributionSubsection }) {
  if (subsection.status === "COMPLETED")
    return (
      <Badge variant="info">
        <CheckIcon strokeWidth={3} />
        Selesai
      </Badge>
    );
  if (subsection.status === "SHORTAGE")
    return (
      <Badge variant="destructive" className="max-w-48 truncate">
        Kurang {subsection.shortageCount}
      </Badge>
    );
  return <Badge variant="outline">Belum selesai</Badge>;
}

/** Kartu bidang: desktop memilih detail di kanan, HP membuka kartunya di tempat. */
function SubsectionCard({
  subsection: s,
  active = false,
  onSelect,
}: {
  subsection: DistributionSubsection;
  active?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        "bg-card shadow-card focus-visible:ring-ring hover:border-primary flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left outline-none focus-visible:ring-4 md:p-4.5",
        active && "border-primary ring-primary ring-1",
      )}
    >
      <span className="min-w-0">
        <span className="text-h6 block">{s.name}</span>
        <span className="text-label text-foreground-secondary">
          {s.claimedCount}/{s.totalCount} diambil
        </span>
      </span>
      <StatusBadge subsection={s} />
    </button>
  );
}

/** Link halaman HR bidang itu; null kalau tokennya belum ada. */
const hrPageUrl = (s: DistributionSubsection) =>
  s.hrAccessToken ? `${location.origin}/hr/${s.hrAccessToken}` : null;

/** Link WhatsApp ke HR, berisi link halaman HR bidang itu (kalau tokennya ada). */
function hrChatLink(po: PoDetail, s: DistributionSubsection) {
  const when = [
    po.distributionDate && shortDate(po.distributionDate),
    po.distributionLocation,
  ]
    .filter(Boolean)
    .join(", ");
  const url = hrPageUrl(s);
  const link = url
    ? ` Konfirmasi penerimaan dan centang anggota yang sudah mengambil di sini: ${url}`
    : "";
  return waLink(
    s.hrWhatsapp,
    `Halo ${s.hrName}! Merch ${s.name} untuk ${po.title} siap diambil${when ? ` (${when})` : ""}.${link}`,
  );
}

const byName = (a: DistributionMember, b: DistributionMember) =>
  a.buyerName.localeCompare(b.buyerName, "id");

/**
 * Detail satu bidang: chat HR, "Tandai sudah semua", lalu anggota urut nama,
 * yang belum diambil di atas dan yang sudah di bawah garis.
 */
function SubsectionDetail({
  subsection: s,
  onChanged,
  onCollapse,
}: {
  subsection: DistributionSubsection;
  /** `financeOpened` = aksi ini membuat semua bidang selesai. */
  onChanged: (financeOpened: boolean) => void;
  /** HP: ketuk judul untuk menutup kartu. */
  onCollapse?: () => void;
}) {
  const { po } = usePo();
  const detail = useApi(`distribution-detail:${s.id}`, () =>
    getDistributionDetail(po.id, s.id),
  );
  const claims = useClaimToggle(async (orderId, claimed) => {
    const result = await setOrderClaim(po.id, orderId, claimed);
    // Muat ulang daftar bidang sekalian memberi tahu kalau Keuangan baru terbuka.
    onChanged(Boolean(result.financeOpened));
  });
  const [confirming, setConfirming] = useState(false);
  const [completing, setCompleting] = useState(false);

  const members = detail.data?.members ?? [];
  const waiting = members
    .filter((m) => !claims.claimedOf(m))
    .sort(
      (a, b) => Number(!a.claimable) - Number(!b.claimable) || byName(a, b),
    );
  const taken = members.filter(claims.claimedOf).sort(byName);
  const remaining = waiting.filter((m) => m.claimable);
  const { shown, hidden, showAll } = useMemberPreview([...waiting, ...taken]);

  async function complete() {
    setCompleting(true);
    try {
      const result = await completeSubsection(po.id, s.id);
      claims.markClaimed(remaining.map((m) => m.orderId));
      setConfirming(false);
      if (!result.financeOpened)
        toast.add({
          title: `${remaining.length} anggota ${s.name} ditandai sudah diambil`,
          type: "success",
        });
      onChanged(Boolean(result.financeOpened));
    } catch (e) {
      setConfirming(false);
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(complete);
    } finally {
      setCompleting(false);
    }
  }

  const title = <span className="text-h5 block">{s.name}</span>;
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2>
            {onCollapse ? (
              <button
                type="button"
                aria-expanded
                onClick={onCollapse}
                className="text-left"
              >
                {title}
              </button>
            ) : (
              title
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
            <a
              href={hrChatLink(po, s)}
              target="_blank"
              rel="noreferrer"
              className="text-label text-primary flex items-center gap-1 font-semibold hover:underline"
            >
              <MessageCircleIcon aria-hidden className="size-3.5" />
              {s.hrName} (HR)
            </a>
            {s.hrAccessToken && (
              <button
                type="button"
                onClick={() =>
                  void copyText(hrPageUrl(s)!, "Link halaman HR disalin")
                }
                className="text-label text-primary flex items-center gap-1 font-semibold hover:underline"
              >
                <LinkIcon aria-hidden className="size-3.5" />
                Salin link HR
              </button>
            )}
          </div>
        </div>
        <p className="text-h4 shrink-0">
          {detail.data ? taken.length : s.claimedCount}/
          {detail.data ? members.length : s.totalCount}
        </p>
      </div>

      {(s.shortageCount > 0 || s.shortages.length > 0) && (
        <p className="bg-destructive-tint text-destructive text-body-sm flex items-center gap-2 rounded-lg px-3.5 py-3 font-semibold">
          <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
          Kurang {shortageText(s)}
        </p>
      )}

      {detail.data && remaining.length > 0 && (
        <Button
          variant="outline"
          size="lg"
          disabled={completing}
          onClick={() => setConfirming(true)}
          className="w-full rounded-full"
        >
          Tandai sudah semua
        </Button>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Tandai ${remaining.length} anggota ${s.name} sudah diambil?`}
        confirmLabel="Tandai"
        tone="default"
        pending={completing}
        onConfirm={complete}
      />

      {detail.error ? (
        <LoadError
          error={detail.error}
          title="Anggota gagal dimuat"
          onRetry={detail.reload}
        />
      ) : !detail.data ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col">
          <ul className="flex flex-col">
            {shown.map((m, i) => {
              const claimed = claims.claimedOf(m);
              // Satu garis di antara yang belum dan yang sudah diambil.
              const divider =
                i > 0 && claimed && !claims.claimedOf(shown[i - 1]);
              return (
                <li
                  key={m.orderId}
                  className={cn(
                    "flex items-center gap-3 py-2",
                    divider && "mt-2 border-t pt-4",
                  )}
                >
                  <ClaimCheckbox
                    checked={claimed}
                    disabled={claims.isBusy(m)}
                    onChange={(value) => claims.toggle(m, value)}
                    label={`${m.buyerName} sudah diambil`}
                  />
                  <span
                    className={cn(
                      "min-w-0 flex-1",
                      !m.claimable && "opacity-60",
                    )}
                  >
                    <span className="text-body-sm block font-bold">
                      {m.buyerName}
                    </span>
                    <span className="text-label text-foreground-secondary block">
                      {m.packageSummary}
                    </span>
                  </span>
                  {!m.claimable && <Badge variant="warning">Belum lunas</Badge>}
                </li>
              );
            })}
          </ul>
          <ShowMore hidden={hidden} onClick={showAll} className="pt-2" />
        </div>
      )}
    </div>
  );
}
