import type { ReactNode } from "react";
import Link from "next/link";
import { CheckIcon } from "lucide-react";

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

/** Halaman tiap fase setelah PO dibuka; fase 1 (wizard) tidak bisa dibuka lagi. */
const phasePaths = [
  null,
  "pesanan",
  "rekap",
  "bayar-vendor",
  "produksi",
  "pembagian",
  "keuangan",
];
export const phaseHrefs = (poId: string) =>
  phasePaths.map((path) =>
    path ? `/dashboard/po/${poId}/${path}` : undefined,
  );

/**
 * Stepper fase PO 1–7; fase aktif tampil sebagai pil berlabel.
 * `compact` = titik saja (kartu PO di HP), `large` = ukuran header wizard desktop.
 * `hrefs[i]` = halaman tahap ke-(i+1); hanya dipakai kalau tahapnya sudah terbuka.
 * Isi hanya untuk halaman yang sudah ada, dan jangan dipakai di dalam link lain.
 */
export function PhaseSteps({
  current,
  compact = false,
  large = false,
  hrefs,
  className,
}: {
  /** 1-based */
  current: number;
  compact?: boolean;
  large?: boolean;
  hrefs?: (string | undefined)[];
  className?: string;
}) {
  return (
    <ol
      className={cn(
        "flex items-center",
        compact ? "gap-1" : large ? "gap-2" : "gap-1.5",
        className,
      )}
    >
      {phases.map((label, i) => {
        const step = i + 1;
        const done = step < current;
        const active = step === current;
        const last = step === phases.length;
        const dot = large ? "size-7 text-label" : undefined;
        return (
          <li
            key={label}
            className={cn(
              "flex items-center",
              compact ? "gap-1" : large ? "gap-2" : "gap-1.5",
              !last && !large && "flex-1",
            )}
          >
            <StepLink
              href={step <= current ? hrefs?.[i] : undefined}
              label={label}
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
                  done ? "bg-foreground" : compact ? "bg-border" : "bg-input",
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Tahap yang punya halaman jadi link; sisanya tampil biasa. */
function StepLink({
  href,
  label,
  children,
}: {
  href?: string;
  label: string;
  children: ReactNode;
}) {
  if (!href) return children;
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className="focus-visible:ring-ring rounded-full outline-none hover:opacity-80 focus-visible:ring-4"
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
