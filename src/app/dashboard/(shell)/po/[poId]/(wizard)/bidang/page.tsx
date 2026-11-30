"use client";

import { usePo } from "../../po-context";
import { PaymentCard } from "./payment-card";
import { ScheduleCard } from "./schedule-card";
import { SubsectionsCard } from "./subsections-card";

export default function BidangPage() {
  const { po } = usePo();
  if (po.status !== "DRAFT")
    return po.status === "OPEN" ? (
      <SubsectionsCard allowEditSaved={false} />
    ) : null;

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
