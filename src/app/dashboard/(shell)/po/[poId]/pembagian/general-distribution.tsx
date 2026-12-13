"use client";

import { useState } from "react";
import { CheckIcon } from "lucide-react";

import {
  ClaimCheckbox,
  MemberList,
  packageLines,
  ShowMore,
  useClaimToggle,
  useMemberPreview,
} from "@/components/claim-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { claimAllOrders, setOrderClaim } from "@/lib/api/endpoints";
import type { DistributionMember } from "@/lib/api/types";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { usePo } from "../po-context";

/**
 * Pembagian PO umum (hi-fi 35b): tanpa bidang dan HR. PIC mencentang sendiri tiap
 * pembeli yang sudah mengambil pesanannya.
 */
export function GeneralDistribution({
  members,
  onChanged,
}: {
  members: DistributionMember[];
  onChanged: () => void;
}) {
  const { po } = usePo();
  const toggle = useClaimToggle(
    (orderId, claimed) => setOrderClaim(po.id, orderId, claimed),
    onChanged,
  );
  // PO Selesai: hanya baca.
  const readOnly = po.status === "COMPLETED";
  const claims = readOnly ? { ...toggle, isBusy: () => true } : toggle;
  const [search, setSearch] = useState("");
  const [claimingAll, setClaimingAll] = useState(false);

  const claimed = members.filter(claims.claimedOf).length;
  const remaining = members.filter((m) => m.claimable && !claims.claimedOf(m));
  const q = search.trim().toLowerCase();
  const filtered = members.filter(
    (m) => !q || m.buyerName.toLowerCase().includes(q),
  );
  const { shown, hidden, showAll } = useMemberPreview(filtered);

  async function claimAll() {
    setClaimingAll(true);
    try {
      await claimAllOrders(po.id);
      claims.markClaimed(remaining.map((m) => m.orderId));
      onChanged();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(claimAll);
    } finally {
      setClaimingAll(false);
    }
  }

  return (
    <div className="flex flex-col gap-3.5 md:gap-4">
      <div className="grid grid-cols-2 gap-2.5 md:gap-4">
        <div className="bg-foreground text-primary-foreground shadow-card-raised flex flex-col gap-1 rounded-xl p-3.5 md:p-5">
          <span className="text-body-sm font-semibold">Sudah diambil</span>
          <span className="flex items-baseline gap-1">
            <span className="text-[26px] leading-none font-extrabold tracking-[-0.02em] md:text-[40px]">
              {claimed}
            </span>
            <span className="text-body-sm font-bold">/ {members.length}</span>
          </span>
        </div>
        <div className="bg-card shadow-card flex flex-col gap-1 rounded-xl border p-3.5 md:p-5">
          <span className="text-body-sm font-semibold">Belum diambil</span>
          <span className="text-[26px] leading-none font-extrabold tracking-[-0.02em] md:text-[40px]">
            {members.length - claimed}
          </span>
        </div>
      </div>

      <section className="bg-card shadow-card flex flex-col overflow-hidden rounded-2xl border">
        <div className="flex flex-col gap-1.5 p-4 md:p-5.5">
          <Label htmlFor="pickup-search">Cari nama</Label>
          <Input
            id="pickup-search"
            type="search"
            value={search}
            placeholder="Ketik nama pembeli"
            onChange={(e) => setSearch(e.target.value)}
            className="md:max-w-80"
          />
        </div>

        {!members.length ? (
          <p className="text-body-sm text-foreground-secondary border-t px-5.5 py-8 text-center">
            Belum ada pesanan yang siap diambil.
          </p>
        ) : !filtered.length ? (
          <p className="text-body-sm text-foreground-secondary border-t px-5.5 py-8 text-center">
            Tidak ada nama yang cocok.
          </p>
        ) : (
          <>
            {/* Desktop: tabel seperti detail bidang. */}
            <table className="hidden w-full md:table">
              <thead className="bg-muted text-caption text-foreground-secondary text-left font-bold tracking-[0.06em] uppercase">
                <tr>
                  <th className="w-[38%] py-3 pr-3 pl-5.5 font-bold">Nama</th>
                  <th className="py-3 font-bold">Isi pesanan</th>
                  <th className="py-3 pr-5.5 text-right font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y border-b">
                {shown.map((m) => {
                  const [first, rest] = packageLines(m.packageSummary);
                  const done = claims.claimedOf(m);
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
                              done ? "font-bold" : "text-foreground-secondary",
                            )}
                          >
                            {done
                              ? "Sudah"
                              : m.claimable
                                ? "Belum"
                                : "Belum lunas"}
                          </span>
                          <ClaimCheckbox
                            checked={done}
                            disabled={claims.isBusy(m)}
                            onChange={(value) => claims.toggle(m, value)}
                            label={`${m.buyerName} sudah mengambil`}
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
              className="hidden border-b px-5.5 py-3.5 md:block"
            />

            {/* HP: daftar nama dengan centang. */}
            <MemberList
              members={filtered}
              claims={claims}
              withLabel
              className="border-t px-4 md:hidden"
            />
          </>
        )}

        <div className="p-4 md:p-5.5">
          <Button
            size="lg"
            disabled={readOnly || claimingAll || !remaining.length}
            onClick={claimAll}
            className="bg-foreground hover:bg-foreground/90 w-full shadow-none"
          >
            {members.length > 0 && !remaining.length ? (
              <>
                <CheckIcon strokeWidth={3} />
                Semua sudah diambil
              </>
            ) : (
              "Tandai sudah diambil"
            )}
          </Button>
        </div>
      </section>
    </div>
  );
}
