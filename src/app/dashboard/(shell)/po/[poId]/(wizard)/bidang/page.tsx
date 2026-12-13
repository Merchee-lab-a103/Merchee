"use client";

import { usePo } from "../../po-context";
import { PaymentCard } from "./payment-card";
import { PublishedScheduleCard, ScheduleCard } from "./schedule-card";
import { SubsectionsCard } from "./subsections-card";

export default function BidangPage() {
  const { po } = usePo();
  // PO umum tidak punya bidang: cukup tanggal, lokasi, dan pembayaran.
  if (po.targetType === "GENERAL")
    return po.status !== "DRAFT" ? (
      <div className="grid gap-3.5 md:gap-5.5 xl:grid-cols-2 xl:items-start">
        <PublishedScheduleCard />
        <PaymentCard readOnly />
      </div>
    ) : (
      <div className="grid gap-3.5 md:gap-5.5 xl:grid-cols-2 xl:items-start">
        <ScheduleCard />
        <PaymentCard />
      </div>
    );

  // Setelah PO dibuka: bidang baru masih bisa ditambah selama PO Dibuka;
  // tanggal pembagian dan lokasi mengikuti `schedule.editable`.
  if (po.status !== "DRAFT")
    return (
      <div className="flex flex-col gap-3.5 md:gap-5.5 xl:flex-row xl:items-start">
        <SubsectionsCard
          allowEditSaved={false}
          readOnly={po.status !== "OPEN"}
        />
        <div className="flex flex-col gap-3.5 md:gap-5.5 xl:w-100 xl:shrink-0">
          <PublishedScheduleCard />
          <PaymentCard readOnly />
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-3.5 md:gap-5.5 xl:flex-row xl:items-start">
      <SubsectionsCard />
      <div className="flex flex-col gap-3.5 md:gap-5.5 xl:w-100 xl:shrink-0">
        <ScheduleCard />
        <PaymentCard />
      </div>
    </div>
  );
}
