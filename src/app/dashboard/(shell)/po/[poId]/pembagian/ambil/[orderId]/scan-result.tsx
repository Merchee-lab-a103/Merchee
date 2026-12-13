"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeftIcon, CheckIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { LoadError } from "@/components/load-failed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { getPicOrder, setOrderClaim } from "@/lib/api/endpoints";
import { useApi } from "@/lib/api/use-api";
import { shortDate } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { OrderSummary } from "@/app/po/[slug]/buyer-ui";
import { ListSkeleton, usePo } from "../../../po-context";

/** Hasil scan QR pembagian (hi-fi 35e): cek pesanan, lalu tandai sudah diambil. */
export function ScanResult() {
  const { po } = usePo();
  const router = useRouter();
  const { orderId } = useParams<{ orderId: string }>();
  const order = useApi(`pic-order:${po.id}:${orderId}`, () =>
    getPicOrder(po.id, orderId),
  );
  const [saving, setSaving] = useState(false);
  const back = `/dashboard/po/${po.id}/pembagian`;
  const data = order.data;
  const ready = data?.status === "READY_FOR_PICKUP";
  const picked = data?.status === "PICKED_UP";

  async function claim() {
    if (!data) return;
    setSaving(true);
    try {
      await setOrderClaim(po.id, data.id, true);
      toast.add({ title: `${data.buyerName} sudah diambil`, type: "success" });
      router.push(back);
    } catch (e) {
      setSaving(false);
      if (!(e instanceof ApiError && e.status === 401)) toastSaveFailed(claim);
    }
  }

  const action = (
    <Button
      size="lg"
      disabled={!ready || saving || po.status === "COMPLETED"}
      onClick={claim}
      className="w-full md:w-auto md:min-w-60"
    >
      {picked ? (
        <>
          <CheckIcon strokeWidth={3} />
          Sudah diambil
          {data?.claimedAt && ` ${shortDate(data.claimedAt)}`}
        </>
      ) : (
        "Tandai diambil"
      )}
    </Button>
  );

  return (
    <div className="mx-auto flex w-full max-w-160 flex-1 flex-col gap-3.5 pb-24 md:gap-5 md:pb-0">
      <Link
        href={back}
        className="text-body-sm text-foreground-secondary hover:text-foreground flex items-center gap-1.5 self-start font-semibold"
      >
        <ArrowLeftIcon className="size-4" />
        Pembagian
      </Link>

      {order.error ? (
        <LoadError
          error={order.error}
          title="Pesanan gagal dimuat"
          onRetry={order.reload}
        />
      ) : !data ? (
        <ListSkeleton />
      ) : (
        <>
          <header className="flex flex-col gap-2">
            <p className="text-label text-foreground-secondary font-semibold">
              {po.title}
            </p>
            <h1 className="md:text-h1 text-[26px] leading-[1.15] font-extrabold tracking-[-0.03em]">
              {data.buyerName}
            </h1>
            <p className="flex flex-wrap items-center gap-2.5">
              {ready ? (
                <Badge variant="warning">Siap diambil</Badge>
              ) : picked ? (
                <Badge variant="outline">Sudah diambil</Badge>
              ) : (
                <Badge variant="destructive">Belum siap diambil</Badge>
              )}
              {data.paidAt && (
                <span className="text-label text-primary font-bold">
                  ✓ Lunas {shortDate(data.paidAt)}
                </span>
              )}
            </p>
          </header>

          {!ready && !picked && (
            <p className="bg-warning-tint text-warning text-body-sm rounded-lg p-4">
              Pesanan ini belum bisa diambil. Cek statusnya di halaman Pesanan.
            </p>
          )}

          <OrderSummary
            title="Pesanan"
            packages={data.packages}
            standalone={data.standalone}
            total={data.totalAmount}
          />

          <div className="hidden md:flex md:justify-end">{action}</div>
        </>
      )}

      <BottomBar>{action}</BottomBar>
    </div>
  );
}
