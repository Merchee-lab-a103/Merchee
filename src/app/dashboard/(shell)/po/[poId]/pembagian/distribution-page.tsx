"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckIcon,
  ChevronDownIcon,
  EllipsisIcon,
  MessageCircleIcon,
} from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import {
  ClaimCheckbox,
  MemberList,
  packageLines,
  ProgressBar,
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
import { ApiError } from "@/lib/api/client";
import {
  completeSubsection,
  distributionExportUrl,
  getDistribution,
  getDistributionDetail,
  setOrderClaim,
} from "@/lib/api/endpoints";
import type {
  DistributionStatus,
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

/** Tahap 5 "Pembagian" (hi-fi 35). Semuanya di satu halaman; jam tidak ditampilkan. */
export function DistributionPage() {
  const { po } = usePo();
  const router = useRouter();
  const desktop = useIsDesktop();
  const base = `/dashboard/po/${po.id}`;
  const list = useApi(`distribution:${po.id}`, () => getDistribution(po.id));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** HP: kartu yang terbuka. `undefined` = kartu pertama. */
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  // Bidang yang sudah ditandai diambil dari halaman ini.
  const [completed, setCompleted] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  const subsections = (list.data?.subsections ?? []).map((s) =>
    completed.has(s.id) ? { ...s, status: "COMPLETED" as const } : s,
  );
  const selected =
    subsections.find((s) => s.id === selectedId) ?? subsections[0];
  const open = openId === undefined ? subsections[0]?.id : openId;
  const onCompleted = (id: string) => {
    setCompleted((all) => new Set(all).add(id));
    list.reload();
  };

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <Header />

      {list.error ? (
        <LoadError
          error={list.error}
          title="Pembagian gagal dimuat"
          onRetry={list.reload}
        />
      ) : !list.data ? (
        <ListSkeleton />
      ) : po.targetType === "GENERAL" ? (
        <GeneralDistribution
          members={list.data.members ?? []}
          onChanged={list.reload}
        />
      ) : (
        <div className="flex flex-col gap-3.5 md:grid md:grid-cols-[minmax(0,1fr)_27rem] md:items-start md:gap-5">
          <div className="flex min-w-0 flex-col gap-3.5 md:gap-4">
            <div className="grid grid-cols-2 gap-2.5 md:gap-4">
              <Stat
                label="Bidang selesai"
                value={
                  subsections.filter((s) => s.status === "COMPLETED").length
                }
                total={list.data.totalSubsections}
                dark
              />
              <Stat
                label={
                  <>
                    <span className="hidden md:inline">
                      Anggota sudah klaim
                    </span>
                    <span className="md:hidden">Sudah klaim</span>
                  </>
                }
                value={list.data.claimedMembers}
                total={list.data.totalMembers}
              />
            </div>

            {!subsections.length && (
              <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border p-6 text-center">
                Belum ada bidang.
              </p>
            )}

            {desktop ? (
              <ul className="grid grid-cols-2 gap-4">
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
            ) : (
              <ul className="flex flex-col gap-2.5">
                {subsections.map((s) => (
                  <li key={s.id}>
                    <AccordionCard
                      subsection={s}
                      open={s.id === open}
                      onToggle={() => setOpenId(s.id === open ? null : s.id)}
                      onCompleted={onCompleted}
                      onClaimed={list.reload}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {desktop && selected && (
            <DetailPanel
              key={selected.id}
              subsection={selected}
              onCompleted={onCompleted}
              onClaimed={list.reload}
            />
          )}
        </div>
      )}

      <BottomBar>
        <Button
          size="lg"
          nativeButton={false}
          render={<Link href={`${base}/keuangan`} />}
          className="w-full"
        >
          Lanjut ke keuangan →
        </Button>
      </BottomBar>
    </div>
  );
}

function Header() {
  const { po } = usePo();
  const [menuOpen, setMenuOpen] = useState(false);
  const base = `/dashboard/po/${po.id}`;
  const when = [
    po.distributionDate && shortDate(po.distributionDate),
    po.distributionLocation,
  ]
    .filter(Boolean)
    .join(" · ");
  // PO umum: daftar diunduh sebagai spreadsheet, seperti Rekap.
  const print =
    po.targetType === "GENERAL" ? (
      <Button
        variant="outline"
        size="lg"
        nativeButton={false}
        render={<a href={distributionExportUrl(po.id)} download />}
        className="md:h-12"
      >
        Export daftar
      </Button>
    ) : (
      <Button
        variant="outline"
        size="lg"
        nativeButton={false}
        render={
          <Link
            href={`/dashboard/po/${po.id}/cetak-pembagian`}
            target="_blank"
          />
        }
        className="md:h-12"
      >
        Cetak daftar per bidang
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
            <Badge className="max-md:bg-primary bg-foreground text-primary-foreground">
              {po.status === "COMPLETED" ? "Selesai" : "Pembagian"}
            </Badge>
            {when && <span>{when}</span>}
          </p>
        </div>
        <div className="hidden shrink-0 gap-2.5 md:flex">
          {print}
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href={`${base}/keuangan`} />}
            className="md:h-12"
          >
            Lanjut ke keuangan →
          </Button>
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

function Stat({
  label,
  value,
  total,
  dark = false,
}: {
  label: ReactNode;
  value: number;
  total: number;
  dark?: boolean;
}) {
  return (
    <div
      className={cn(
        "bg-card shadow-card flex flex-col gap-1 rounded-xl border p-3.5 md:p-5",
        dark &&
          "md:bg-foreground md:text-primary-foreground md:border-foreground md:shadow-card-raised",
      )}
    >
      <span className="text-body-sm font-semibold">{label}</span>
      <span className="flex items-baseline gap-1">
        <span className="text-[26px] leading-none font-extrabold tracking-[-0.02em] md:text-[40px]">
          {value}
        </span>
        <span className="text-body-sm font-bold">/ {total}</span>
      </span>
    </div>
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

function StatusBadge({
  subsection,
  detailed = false,
}: {
  subsection: DistributionSubsection;
  /** HP menuliskan barang yang kurang. */
  detailed?: boolean;
}) {
  const status: DistributionStatus = subsection.status;
  if (status === "COMPLETED")
    return (
      <Badge variant="info">
        <CheckIcon strokeWidth={3} />
        Selesai
      </Badge>
    );
  if (status === "SHORTAGE")
    return (
      <Badge variant="destructive" className="max-w-48 truncate">
        Kurang {detailed ? shortageText(subsection) : subsection.shortageCount}
      </Badge>
    );
  return <Badge variant="warning">Siap</Badge>;
}

/** Desktop: kartu bidang; klik = detail di kanan berganti. */
function SubsectionCard({
  subsection: s,
  active,
  onSelect,
}: {
  subsection: DistributionSubsection;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        "bg-card shadow-card focus-visible:ring-ring hover:border-primary flex w-full flex-col gap-3 rounded-xl border p-4.5 text-left outline-none focus-visible:ring-4",
        active && "border-primary ring-primary ring-1",
      )}
    >
      <div className="flex w-full items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-h6">{s.name}</p>
          <p className="text-label text-foreground-secondary">HR {s.hrName}</p>
        </div>
        <StatusBadge subsection={s} />
      </div>
      <div className="flex w-full flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <span className="text-body-sm">Klaim</span>
          <span>
            <span className="text-h6">{s.claimedCount}</span>{" "}
            <span className="text-label text-foreground-secondary">
              / {s.totalCount}
            </span>
          </span>
        </div>
        <ProgressBar value={s.claimedCount} max={s.totalCount} />
      </div>
    </button>
  );
}

/** Link WhatsApp ke HR, berisi link halaman HR bidang itu (kalau tokennya ada). */
function hrChatLink(po: PoDetail, s: DistributionSubsection) {
  const when = [
    po.distributionDate && shortDate(po.distributionDate),
    po.distributionLocation,
  ]
    .filter(Boolean)
    .join(", ");
  const link = s.hrAccessToken
    ? ` Konfirmasi penerimaan dan centang anggota yang sudah klaim di sini: ${location.origin}/hr/${s.hrAccessToken}`
    : "";
  return waLink(
    s.hrWhatsapp,
    `Halo ${s.hrName}! Merch ${s.name} untuk ${po.title} siap diambil${when ? ` (${when})` : ""}.${link}`,
  );
}

/** Data detail + centang klaim + "Tandai sudah diambil" untuk satu bidang. */
function useSubsectionDetail(
  subsection: DistributionSubsection,
  onCompleted: (id: string) => void,
  onClaimed: () => void,
) {
  const { po } = usePo();
  const detail = useApi(`distribution-detail:${subsection.id}`, () =>
    getDistributionDetail(po.id, subsection.id),
  );
  const toggle = useClaimToggle(
    (orderId, claimed) => setOrderClaim(po.id, orderId, claimed),
    onClaimed,
  );
  // PO Selesai: hanya baca, jadi semua centang dan tombol nonaktif.
  const readOnly = po.status === "COMPLETED";
  const claims = readOnly ? { ...toggle, isBusy: () => true } : toggle;
  const [completing, setCompleting] = useState(false);

  async function complete() {
    setCompleting(true);
    try {
      await completeSubsection(po.id, subsection.id);
      onCompleted(subsection.id);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(complete);
    } finally {
      setCompleting(false);
    }
  }

  const members = detail.data?.members ?? [];
  const claimedCount = members.filter(claims.claimedOf).length;
  const done = subsection.status === "COMPLETED";
  const completeButton = (className?: string) => (
    <Button
      size="lg"
      disabled={done || completing || readOnly}
      onClick={complete}
      className={cn(
        "bg-foreground hover:bg-foreground/90 shadow-none",
        className,
      )}
    >
      {done ? (
        <>
          <CheckIcon strokeWidth={3} />
          Sudah diambil
        </>
      ) : (
        "Tandai sudah diambil"
      )}
    </Button>
  );
  return {
    detail,
    claims,
    members,
    claimedCount,
    completeButton,
    chatHref: hrChatLink(po, subsection),
  };
}

/** Kekurangan tetap tertulis walau bidang sudah ditandai diambil. */
function ShortageNote({ subsection }: { subsection: DistributionSubsection }) {
  if (!subsection.shortageCount && !subsection.shortages.length) return null;
  return (
    <p className="bg-destructive-tint text-destructive text-label rounded-lg px-3 py-2 font-bold">
      Kurang {shortageText(subsection)}
    </p>
  );
}

/** Desktop: detail bidang terpilih (kartu kanan). */
function DetailPanel({
  subsection: s,
  onCompleted,
  onClaimed,
}: {
  subsection: DistributionSubsection;
  onCompleted: (id: string) => void;
  onClaimed: () => void;
}) {
  const { detail, claims, members, claimedCount, completeButton, chatHref } =
    useSubsectionDetail(s, onCompleted, onClaimed);
  const { shown, hidden, showAll } = useMemberPreview(members);

  return (
    <section className="bg-card shadow-card sticky top-8 flex flex-col overflow-hidden rounded-2xl border">
      <div className="flex items-start justify-between gap-3 p-5.5">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-h4">{s.name}</h2>
          <p className="text-body-sm text-foreground-secondary">
            HR {s.hrName}
          </p>
          <Button
            variant="outline"
            size="md"
            nativeButton={false}
            render={<a href={chatHref} target="_blank" rel="noreferrer" />}
            className="text-accent-foreground mt-2 self-start rounded-full"
          >
            <MessageCircleIcon className="size-4" />
            Chat HR
          </Button>
        </div>
        <p className="shrink-0">
          <span className="text-primary text-h2">{claimedCount}</span>{" "}
          <span className="text-body-sm font-bold">
            / {members.length || s.totalCount} klaim
          </span>
        </p>
      </div>
      <ShortageNote subsection={s} />

      {detail.error ? (
        <LoadError
          error={detail.error}
          title="Anggota gagal dimuat"
          onRetry={detail.reload}
        />
      ) : !detail.data ? (
        <div className="flex flex-col gap-2 p-5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : (
        <>
          <table className="w-full">
            <thead className="bg-muted text-caption text-foreground-secondary text-left font-bold tracking-[0.06em] uppercase">
              <tr>
                {/* Nama diberi lebar tetap supaya tidak terdesak isi paket yang panjang. */}
                <th className="w-[34%] py-3 pr-3 pl-5.5 font-bold">Nama</th>
                <th className="py-3 font-bold">Isi paket</th>
                <th className="py-3 pr-5.5 text-right font-bold">Klaim</th>
              </tr>
            </thead>
            <tbody className="divide-y border-b">
              {shown.map((m) => {
                const [first, rest] = packageLines(m.packageSummary);
                const claimed = claims.claimedOf(m);
                return (
                  <tr key={m.orderId}>
                    <td className="text-body-sm py-3 pr-3 pl-5.5 font-bold">
                      {m.buyerName}
                    </td>
                    <td className="text-body-sm py-3 pr-3">
                      <p>{first}</p>
                      {rest && (
                        <p className="text-label text-foreground-secondary">
                          {rest}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-5.5">
                      <span className="flex items-center justify-end gap-2.5">
                        <span
                          className={cn(
                            "text-label",
                            claimed ? "font-bold" : "text-foreground-secondary",
                          )}
                        >
                          {claimed
                            ? "Sudah"
                            : m.claimable
                              ? "Belum"
                              : "Belum lunas"}
                        </span>
                        <ClaimCheckbox
                          checked={claimed}
                          disabled={claims.isBusy(m)}
                          onChange={(value) => claims.toggle(m, value)}
                          label={`${m.buyerName} sudah klaim`}
                        />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <ShowMore
            hidden={hidden}
            onClick={showAll}
            className="border-b px-5.5 py-3.5"
          />
        </>
      )}
      <div className="p-5.5">{completeButton("w-full")}</div>
    </section>
  );
}

/** HP: kartu bidang yang diketuk terbuka di tempat. */
function AccordionCard({
  subsection: s,
  open,
  onToggle,
  onCompleted,
  onClaimed,
}: {
  subsection: DistributionSubsection;
  open: boolean;
  onToggle: () => void;
  onCompleted: (id: string) => void;
  onClaimed: () => void;
}) {
  return (
    <div
      className={cn(
        "bg-card shadow-card rounded-xl border",
        open && "border-primary border-2",
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-2.5 p-3.5 text-left"
      >
        <div className="min-w-0 flex-1">
          <p className="text-body-lg font-extrabold">{s.name}</p>
          <p className="text-label text-foreground-secondary">
            HR {s.hrName} · {s.claimedCount} / {s.totalCount} klaim
          </p>
        </div>
        <StatusBadge subsection={s} detailed />
        <ChevronDownIcon
          className={cn(
            "size-4 shrink-0 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <AccordionBody
          subsection={s}
          onCompleted={onCompleted}
          onClaimed={onClaimed}
        />
      )}
    </div>
  );
}

function AccordionBody({
  subsection: s,
  onCompleted,
  onClaimed,
}: {
  subsection: DistributionSubsection;
  onCompleted: (id: string) => void;
  onClaimed: () => void;
}) {
  const { detail, claims, members, completeButton, chatHref } =
    useSubsectionDetail(s, onCompleted, onClaimed);
  return (
    <div className="flex flex-col gap-3 border-t px-3.5 pb-3.5">
      {detail.error ? (
        <LoadError
          error={detail.error}
          title="Anggota gagal dimuat"
          onRetry={detail.reload}
        />
      ) : !detail.data ? (
        <Skeleton className="mt-3 h-40" />
      ) : (
        <MemberList members={members} claims={claims} withLabel />
      )}
      <ShortageNote subsection={s} />
      {/* Chat selebar isinya, sisa lebar untuk tombol utama supaya tidak keluar kartu di 375 px. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
        <Button
          variant="secondary"
          size="lg"
          nativeButton={false}
          render={<a href={chatHref} target="_blank" rel="noreferrer" />}
          className="bg-accent text-accent-foreground text-body px-4"
        >
          Chat HR
        </Button>
        {completeButton("text-body min-w-0 px-4")}
      </div>
    </div>
  );
}
