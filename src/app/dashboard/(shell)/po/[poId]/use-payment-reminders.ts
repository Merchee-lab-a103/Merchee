"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";
import { getUnpaidReminder, sendUnpaidReminder } from "@/lib/api/endpoints";
import { useApi } from "@/lib/api/use-api";

export function usePaymentReminders(poId: string, unpaid: number) {
  const { data, reload } = useApi(
    unpaid ? `unpaid-reminder:${poId}` : null,
    () => getUnpaidReminder(poId),
  );
  const [busy, setBusy] = useState(false);
  const pending = data?.unpaidBuyers.some(
    ({ state }) => state === "QUEUED" || state === "SENDING",
  );
  const failed =
    data?.unpaidBuyers.filter(({ state }) => state === "FAILED").length ?? 0;
  const lastSent = data?.unpaidBuyers.reduce<string | null>(
    (latest, { sentAt }) =>
      sentAt && (!latest || sentAt > latest) ? sentAt : latest,
    null,
  );
  const time =
    lastSent &&
    new Intl.DateTimeFormat("id-ID", {
      timeStyle: "short",
      timeZone: "Asia/Jakarta",
    }).format(new Date(lastSent));
  const deliverySummary = [
    pending && "Pengingat dalam antrean",
    failed > 0 && `${failed} email gagal dikirim`,
    time && `Terakhir diingatkan pukul ${time} WIB`,
  ]
    .filter(Boolean)
    .join(" · ");
  useEffect(() => {
    const timer = window.setInterval(reload, pending ? 3000 : 30_000);
    return () => window.clearInterval(timer);
  }, [pending, reload]);

  async function remind(orderId?: string) {
    if (busy) return;
    setBusy(true);
    try {
      const { queued, alreadyRequested } = await sendUnpaidReminder(
        poId,
        orderId,
      );
      toast.add({
        title: queued
          ? `${queued} email pengingat masuk antrean`
          : alreadyRequested
            ? "Pengingat hari ini sudah diminta."
            : "Tidak ada pesanan belum bayar.",
      });
      reload();
    } catch (error) {
      toast.add({
        title:
          error instanceof Error
            ? error.message
            : "Gagal mengantrekan pengingat.",
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  }
  return {
    data,
    reload,
    remind,
    deliverySummary,
    canRemind: Boolean(data) && !busy,
  };
}
