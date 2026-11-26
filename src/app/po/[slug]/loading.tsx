import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

import { BuyerBrand } from "./buyer-ui";

export default function Loading() {
  return (
    <div role="status" className="space-y-4 motion-reduce:[&_*]:animate-none">
      <span className="sr-only">Memuat PO…</span>
      <div className="space-y-3" aria-hidden="true">
        <BuyerBrand />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Card className="gap-3 p-3">
          <Skeleton className="aspect-[2/1] w-full rounded-lg" />
          <Skeleton className="h-5 w-1/2" />
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-11 rounded-md" />
            ))}
          </div>
        </Card>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </div>
    </div>
  );
}
