import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

import { BuyerOrdersShell } from "./shell";

export default function Loading() {
  return (
    <BuyerOrdersShell>
      <div role="status" className="space-y-3 motion-reduce:[&_*]:animate-none">
        <span className="sr-only">Memuat pesanan…</span>
        <Skeleton aria-hidden="true" className="h-6 w-40" />
        <div aria-hidden="true" className="grid gap-3 lg:grid-cols-2 lg:gap-6">
          {Array.from({ length: 2 }, (_, index) => (
            <Card key={index} className="gap-3 p-4.5 lg:p-6">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-11 w-full rounded-full" />
            </Card>
          ))}
        </div>
      </div>
    </BuyerOrdersShell>
  );
}
