import Image from "next/image";
import type { ReactNode } from "react";

import { BottomBar } from "@/components/bottom-bar";
import { Card } from "@/components/ui/card";
import { rupiah } from "@/lib/format";

export function BuyerColumns({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(19rem,34%)] lg:items-start lg:gap-6 lg:space-y-0">
      {children}
    </div>
  );
}

export function BuyerBrand({ children = "Merchee" }: { children?: ReactNode }) {
  return (
    <div className="text-label text-accent-foreground flex items-center gap-1.5 font-extrabold">
      <Image
        src="/logo-temp.png"
        alt=""
        width={24}
        height={24}
        className="shrink-0 rounded-sm"
      />
      <span className="min-w-0 wrap-break-word">{children}</span>
    </div>
  );
}

export function TotalBar({
  total,
  children,
}: {
  total: number;
  children: ReactNode;
}) {
  return (
    <BottomBar className="mx-auto flex max-w-107.5 items-center gap-3 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] md:flex lg:static lg:z-auto lg:max-w-none lg:flex-col lg:items-stretch lg:rounded-xl lg:border lg:px-4 lg:py-4">
      <div className="min-w-0 shrink-0">
        <p className="text-caption text-muted-foreground">Total</p>
        <p className="text-h6 tabular-nums" role="status">
          {rupiah(total)}
        </p>
      </div>
      {children}
    </BottomBar>
  );
}

export type SummaryItem = {
  id: string;
  name: string;
  quantity: number;
  options: string[];
  amount?: number;
};

export function summaryOptions(
  options: unknown,
  variants: { typeName: string }[],
) {
  if (!options || typeof options !== "object" || Array.isArray(options))
    return [];

  const entries = new Map(Object.entries(options));
  const keys = new Set([
    ...variants.map(({ typeName }) => typeName),
    ...entries.keys(),
  ]);
  return Array.from(keys, (name) => entries.get(name)).filter(
    (value): value is string => typeof value === "string",
  );
}

function SummaryLine({ item }: { item: SummaryItem }) {
  return (
    <li className="text-body-sm text-foreground-secondary flex items-start justify-between gap-2">
      <span className="min-w-0 wrap-break-word">
        {item.name}
        {item.quantity > 1 && ` × ${item.quantity}`}
        {item.options.length > 0 && ` · ${item.options.join(" · ")}`}
      </span>
      {item.amount !== undefined && (
        <span className="shrink-0 font-bold">{rupiah(item.amount)}</span>
      )}
    </li>
  );
}

export function OrderSummary({
  title,
  packages,
  standalone,
  total,
}: {
  title: string;
  packages: {
    id: string;
    name: string;
    amount: number;
    items: SummaryItem[];
  }[];
  standalone: SummaryItem[];
  total?: number;
}) {
  return (
    <Card className="gap-2.5 p-4 lg:gap-3 lg:p-5">
      <h2 className="text-title">{title}</h2>
      {packages.map((pkg) => (
        <div key={pkg.id} className="space-y-1.5">
          <p className="flex justify-between gap-2 font-extrabold">
            <span className="min-w-0 wrap-break-word">{pkg.name}</span>
            <span className="shrink-0">{rupiah(pkg.amount)}</span>
          </p>
          <ul className="list-disc space-y-1 pl-4 [&>li]:list-item">
            {pkg.items.map((item) => (
              <SummaryLine key={item.id} item={item} />
            ))}
          </ul>
        </div>
      ))}
      {standalone.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-extrabold">
            {packages.length ? "Barang tambahan" : "Beli satuan"}
          </p>
          <ul className="space-y-1">
            {standalone.map((item) => (
              <SummaryLine key={item.id} item={item} />
            ))}
          </ul>
        </div>
      )}
      {total !== undefined && (
        <p className="flex justify-between gap-2 border-t pt-2 font-extrabold">
          <span>Total</span>
          <span>{rupiah(total)}</span>
        </p>
      )}
    </Card>
  );
}
