"use client";

import { useState } from "react";
import { CheckIcon } from "lucide-react";

import { ApiError } from "@/lib/api/client";
import type { DistributionMember } from "@/lib/api/types";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

/** Jumlah anggota yang tampil sebelum "+{n} orang lainnya". */
export const MEMBER_PREVIEW = 7;

/** Kotak centang diambil: sekali klik ganti Belum / Sudah. */
export function ClaimCheckbox({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled || !onChange}
      onClick={() => onChange?.(!checked)}
      className={cn(
        "focus-visible:ring-ring flex size-7 shrink-0 items-center justify-center rounded-md border-2 outline-none focus-visible:ring-4 disabled:opacity-60",
        checked
          ? "bg-primary border-primary text-primary-foreground"
          : "bg-card border-input",
      )}
    >
      {checked && <CheckIcon className="size-4" strokeWidth={3} />}
    </button>
  );
}

export function ProgressBar({
  value,
  max,
  className,
}: {
  value: number;
  max: number;
  className?: string;
}) {
  const percent = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cn("bg-muted h-1.5 overflow-hidden rounded-full", className)}
    >
      <div
        className="bg-primary h-full rounded-full"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

/** "Kaos L · Tumbler · Topi" → ["Kaos L", "Tumbler · Topi"] */
export function packageLines(summary: string) {
  const [first, ...rest] = summary.split(" · ");
  return [first, rest.length ? rest.join(" · ") : null] as const;
}

/**
 * Yang belum diambil di atas, yang sudah di bawah; urutan asli tetap di dalam
 * tiap kelompok. Pindah begitu dicentang, jadi nama berikutnya selalu di atas.
 */
export const unclaimedFirst = (
  members: DistributionMember[],
  claimedOf: (m: DistributionMember) => boolean,
) => [...members].sort((a, b) => Number(claimedOf(a)) - Number(claimedOf(b)));

/** Daftar nama yang dipotong jadi 7 dulu; "+{n} orang lainnya" membuka sisanya. */
export function useMemberPreview<T>(members: T[]) {
  const [all, setAll] = useState(false);
  const hidden = all ? 0 : Math.max(0, members.length - MEMBER_PREVIEW);
  return {
    shown: hidden ? members.slice(0, MEMBER_PREVIEW) : members,
    hidden,
    showAll: () => setAll(true),
  };
}

export function ShowMore({
  hidden,
  onClick,
  className,
}: {
  hidden: number;
  onClick: () => void;
  className?: string;
}) {
  if (!hidden) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "text-label text-foreground-secondary hover:text-primary text-left font-semibold",
        className,
      )}
    >
      +{hidden} orang lainnya
    </button>
  );
}

/**
 * Centang diambil yang langsung disimpan. Nilai yang sudah tersimpan diingat di sini,
 * jadi centang tidak berkedip balik sambil data dimuat ulang.
 */
export function useClaimToggle(
  save: (orderId: string, claimed: boolean) => Promise<unknown>,
  onSaved?: () => void,
) {
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  async function toggle(member: DistributionMember, claimed: boolean) {
    const id = member.orderId;
    setBusy((b) => ({ ...b, [id]: claimed }));
    try {
      await save(id, claimed);
      setSaved((s) => ({ ...s, [id]: claimed }));
      onSaved?.();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(() => toggle(member, claimed));
    } finally {
      setBusy((b) => {
        const next = { ...b };
        delete next[id];
        return next;
      });
    }
  }

  return {
    toggle,
    claimedOf: (m: DistributionMember) =>
      busy[m.orderId] ?? saved[m.orderId] ?? m.claimed,
    isBusy: (m: DistributionMember) => !m.claimable || m.orderId in busy,
    /** Setelah "Tandai sudah semua". */
    markClaimed: (ids: string[]) =>
      setSaved((s) => ({
        ...s,
        ...Object.fromEntries(ids.map((id) => [id, true])),
      })),
  };
}

export type ClaimState = ReturnType<typeof useClaimToggle>;

/** Daftar anggota bergaya HP (nama, isi paket, centang). Tanpa `claims` = hanya dilihat. */
export function MemberList({
  members,
  claims,
  withLabel = false,
  className,
}: {
  members: DistributionMember[];
  claims?: ClaimState;
  /** Tampilkan teks "Sudah" / "Belum" di samping centang. */
  withLabel?: boolean;
  className?: string;
}) {
  const { shown, hidden, showAll } = useMemberPreview(members);
  return (
    <div className={cn("flex flex-col", className)}>
      <ul className="divide-y">
        {shown.map((m) => {
          const claimed = claims?.claimedOf(m) ?? m.claimed;
          return (
            <li key={m.orderId} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-body font-bold">{m.buyerName}</p>
                <p className="text-label text-foreground-secondary">
                  {m.packageSummary}
                </p>
              </div>
              {claims && withLabel && (
                <span className="text-label font-bold">
                  {claimed ? "Sudah" : m.claimable ? "Belum" : "Belum lunas"}
                </span>
              )}
              {claims && (
                <ClaimCheckbox
                  checked={claimed}
                  disabled={claims.isBusy(m)}
                  onChange={(value) => claims.toggle(m, value)}
                  label={`${m.buyerName} sudah diambil`}
                />
              )}
            </li>
          );
        })}
      </ul>
      <ShowMore hidden={hidden} onClick={showAll} className="py-2.5" />
    </div>
  );
}
