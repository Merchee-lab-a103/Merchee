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
    <div className="flex flex-col gap-3.5 md:flex-row md:items-start md:gap-5.5">
      <SubsectionsCard />
      <div className="flex flex-col gap-3.5 md:w-115 md:shrink-0 md:gap-5.5">
        <ScheduleCard />
        <PaymentCard />
      </div>
    </div>
  );
}
