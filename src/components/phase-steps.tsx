"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { CheckIcon } from "lucide-react";

import type { PoStatus } from "@/lib/api/types";
import { cn } from "@/lib/utils";

export const phases = [
  "Atur produk",
  "Pesanan & bayar",
  "Rekap",
  "Bayar vendor",
  "Produksi",
  "Pembagian",
  "Keuangan",
] as const;

/** Halaman tiap fase. Fase 1 membuka langkah pertama wizard. */
const phasePaths = [
  "barang",
  "pesanan",
  "rekap",
  "bayar-vendor",
  "produksi",
  "pembagian",
  "keuangan",
];

/** Data PO yang menentukan fase: status dan `currentStep` dari BE. */
type PoStage = { id: string; status: PoStatus; currentStep: number };

export const phasePath = (poId: string, phase: number) =>
  `/dashboard/po/${poId}/${phasePaths[phase - 1]}`;

/**
 * Fase yang sedang berjalan (1–7). `currentStep` BE memakai 6 tahap
 * (3 rekap, 4 produksi, 5 pembagian, 6 keuangan); FE menyisipkan Bayar vendor
 * sebagai fase 4, jadi tahap BE 4–6 bergeser +1.
 */
export function poPhase({ status, currentStep }: Omit<PoStage, "id">) {
  if (status === "DRAFT") return 1;
  if (status === "OPEN") return 2;
  if (status === "COMPLETED") return 7;
  const step = Math.min(6, Math.max(3, currentStep));
  return step >= 4 ? step + 1 : step;
}

/**
 * Fase yang halamannya boleh dibuka. Fase 1 selalu bisa dilihat (setelah PO
 * dibuka hanya baca), lalu sisanya terbuka per kelompok:
 * - Dibuka: 1–2.
 * - Ditutup: 3 Rekap + 4 Bayar vendor bersamaan;
 *   5 Produksi setelah semua vendor dibayar (BE: `currentStep` ≥ 4);
 *   6 Pembagian + 7 Keuangan setelah barang ditandai datang (BE: `currentStep` ≥ 5).
 * - Selesai: semua, hanya baca.
 */
export function canOpenPhase(po: Omit<PoStage, "id">, phase: number) {
  if (phase === 1) return true;
  if (po.status === "DRAFT") return false;
  if (po.status === "OPEN") return phase === 2;
  if (po.status === "COMPLETED") return true;
  if (phase <= 4) return true;
  return po.currentStep >= (phase === 5 ? 4 : 5);
}

/**
 * Stepper fase PO 1–7. `current` = fase halaman ini (pil berlabel).
 * Dengan `po`: fase yang sudah dilewati diberi centang, dan fase yang boleh dibuka
 * jadi link. Tanpa `po` (kartu daftar PO, sudah di dalam link) hanya tampilan.
 * `compact` = titik saja (kartu PO di HP), `large` = ukuran header desktop.
 */
export function PhaseSteps({
  current,
  po,
  onNext,
  compact = false,
  large = false,
  className,
}: {
  /** 1-based */
  current: number;
  po?: PoStage;
  /**
   * Fase berikutnya yang belum terbuka bisa diklik, mis. membuka konfirmasi
   * "Tutup PO" atau "Buka PO" yang sama dengan tombol utama halaman.
   */
  onNext?: () => void;
  compact?: boolean;
  large?: boolean;
  className?: string;
}) {
  // Sampai mana PO berjalan; PO selesai berarti semua fase beres. Fase sebelum
  // halaman yang dibuka juga dianggap beres, mis. Rekap saat di Bayar vendor
  // (keduanya terbuka bersamaan dan Rekap tidak punya langkah penyelesaian).
  const reached = po
    ? po.status === "COMPLETED"
      ? phases.length + 1
      : Math.max(poPhase(po), current)
    : current;
  // Stepper HP di header PO: kalau tidak muat, bisa digeser, dan tahap aktif
  // langsung terlihat (digulir ke tengah).
  const scroll = Boolean(po) && !large && !compact;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = list.current;
    const active = ol?.querySelector<HTMLElement>("[aria-current=step]");
    if (!scroll || !ol || !active || ol.scrollWidth <= ol.clientWidth) return;
    const left = active.getBoundingClientRect().left;
    ol.scrollLeft +=
      left -
      ol.getBoundingClientRect().left -
      (ol.clientWidth - active.offsetWidth) / 2;
  }, [scroll, current]);
  return (
    <ol
      ref={list}
      className={cn(
        "flex items-center",
        compact ? "gap-1" : large ? "gap-2" : "gap-1.5",
        // Ruang untuk cincin fokus, karena overflow memotong tepi.
        scroll &&
          "-m-1 [scrollbar-width:none] overflow-x-auto p-1 [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {phases.map((label, i) => {
        const step = i + 1;
        const done = step < reached && step !== current;
        const active = step === current;
        const href =
          po && !active && canOpenPhase(po, step)
            ? phasePath(po.id, step)
            : undefined;
        const last = step === phases.length;
        const dot = large ? "size-7 text-label" : undefined;
        return (
          <li
            key={label}
            className={cn(
              "group/step flex items-center",
              compact ? "gap-1" : large ? "gap-2" : "gap-1.5",
              // Fase yang di-hover naik ke atas, supaya pilnya menimpa tetangganya.
              large && "relative focus-within:z-20 hover:z-20",
              !last && !large && "flex-1",
              scroll && "shrink-0",
            )}
          >
            <StepLink
              href={href}
              onClick={!href && step === current + 1 ? onNext : undefined}
              label={label}
              large={large}
            >
              {active && !compact ? (
                <span
                  className={cn(
                    "border-primary bg-card flex shrink-0 items-center rounded-full border",
                    large
                      ? "h-9.5 gap-2 pr-4.25 pl-1.25 shadow-[0_6px_8px_rgb(47_92_232/0.18)]"
                      : "h-7.5 gap-1.5 pr-3.25 pl-1",
                  )}
                >
                  <Dot
                    step={step}
                    state="active"
                    className={large ? dot : "size-5.5"}
                  />
                  <span
                    className={cn(
                      "whitespace-nowrap",
                      large
                        ? "text-body-sm font-bold"
                        : "text-label font-extrabold",
                    )}
                  >
                    {label}
                  </span>
                </span>
              ) : large ? (
                // Label fase lain muncul saat diarahkan kursor atau difokus, sebagai
                // pil abu-abu yang melayang di atas tetangganya, jadi barisan tidak
                // bergeser. Pil tidak menangkap kursor, jadi hover tetap mengikuti
                // area asli tiap fase (titik + garisnya) dan pindah ke fase sebelah
                // begitu kursor masuk ke areanya. Bingkai transparan menyamakan
                // ukuran dengan pil aktif.
                <span className="relative flex h-9.5 items-center rounded-full border border-transparent px-1.25">
                  <Dot
                    step={step}
                    state={done ? "done" : "todo"}
                    label={label}
                    className={dot}
                  />
                  <span
                    aria-hidden
                    className="border-input bg-card pointer-events-none invisible absolute -top-px -left-px z-10 flex h-9.5 origin-left scale-95 items-center gap-2 rounded-full border pr-4.25 pl-1.25 opacity-0 shadow-[0_4px_10px_rgb(11_27_63/0.08)] transition duration-150 ease-out group-focus-within/step:visible group-focus-within/step:scale-104 group-focus-within/step:opacity-100 group-hover/step:visible group-hover/step:scale-104 group-hover/step:opacity-100 motion-reduce:transition-none"
                  >
                    <Dot
                      step={step}
                      state={done ? "done" : "todo"}
                      className={dot}
                    />
                    <span
                      className={cn(
                        "text-body-sm whitespace-nowrap",
                        done
                          ? "text-foreground font-bold"
                          : "text-foreground-secondary font-semibold",
                      )}
                    >
                      {label}
                    </span>
                  </span>
                </span>
              ) : (
                <Dot
                  step={step}
                  state={done ? "done" : active ? "active" : "todo"}
                  label={label}
                  className={dot}
                />
              )}
            </StepLink>
            {!last && (
              <span
                className={cn(
                  "h-0.5 rounded-full",
                  large ? "w-6" : "flex-1",
                  scroll && "min-w-3",
                  step < reached
                    ? "bg-foreground"
                    : compact
                      ? "bg-border"
                      : "bg-input",
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Tahap yang punya halaman jadi link, fase berikutnya bisa jadi tombol; sisanya tampil biasa. */
function StepLink({
  href,
  onClick,
  label,
  large,
  children,
}: {
  href?: string;
  onClick?: () => void;
  label: string;
  /** Desktop sudah punya pil hover: tanpa tooltip bawaan dan tanpa efek pudar. */
  large?: boolean;
  children: ReactNode;
}) {
  const className = cn(
    "focus-visible:ring-ring rounded-full outline-none focus-visible:ring-4",
    !large && "hover:opacity-80",
  );
  if (onClick)
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={large ? undefined : label}
        className={cn(className, "cursor-pointer")}
      >
        {children}
      </button>
    );
  if (!href) return children;
  return (
    <Link
      href={href}
      aria-label={label}
      title={large ? undefined : label}
      className={className}
    >
      {children}
    </Link>
  );
}

function Dot({
  step,
  state,
  label,
  className,
}: {
  step: number;
  state: "done" | "active" | "todo";
  label?: string;
  className?: string;
}) {
  return (
    <span
      aria-label={label}
      aria-current={state === "active" ? "step" : undefined}
      className={cn(
        "text-caption flex size-6 shrink-0 items-center justify-center rounded-full font-extrabold",
        state === "done" && "bg-foreground text-primary-foreground",
        state === "active" && "bg-primary text-primary-foreground",
        state === "todo" &&
          "border-input text-foreground-secondary bg-card border",
        className,
      )}
    >
      {state === "done" ? (
        <CheckIcon className="size-3.5" strokeWidth={3} />
      ) : (
        step
      )}
    </span>
  );
}
