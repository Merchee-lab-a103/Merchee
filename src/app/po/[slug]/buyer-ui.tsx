import Image from "next/image";
import type { ReactNode } from "react";
import { CheckIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { Card } from "@/components/ui/card";
import { rupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

export function BuyerColumns({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(19rem,34%)] lg:items-start lg:gap-6 lg:space-y-0">
      {children}
    </div>
  );
}

/** Baris kecil di atas judul. Di desktop logonya sudah ada di header atas. */
export function BuyerBrand({
  children = "Merchee",
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "text-label text-accent-foreground flex items-center gap-1.5 font-extrabold",
        className,
      )}
    >
      <Image
        src="/logo-temp.png"
        alt=""
        width={24}
        height={24}
        className="shrink-0 rounded-sm lg:hidden"
      />
      <span className="min-w-0 wrap-break-word">{children}</span>
    </div>
  );
}

/**
 * HP: bar bawah berisi total dan tombol. Desktop: satu kartu di kolom kanan berisi
 * ringkasan pesanan (`summary`), total, dan tombol.
 */
export function TotalBar({
  total,
  summary,
  children,
}: {
  total: number;
  summary?: ReactNode;
  children: ReactNode;
}) {
  return (
    <BottomBar className="lg:shadow-card flex items-center gap-3 px-[clamp(1.25rem,4vw,2.5rem)] pb-[max(1rem,env(safe-area-inset-bottom))] md:flex lg:static lg:z-auto lg:flex-col lg:items-stretch lg:gap-4 lg:rounded-2xl lg:border lg:p-6">
      {summary && <div className="hidden lg:block">{summary}</div>}
      <div className="min-w-0 shrink-0">
        <p className="text-caption lg:text-label text-muted-foreground">
          Total
        </p>
        <p className="text-h6 lg:text-h3 tabular-nums" role="status">
          {rupiah(total)}
        </p>
      </div>
      {children}
    </BottomBar>
  );
}

const steps = ["Pilih merch", "Data kamu", "Bayar"];

/** Langkah pesan: garis di HP, langkah berlabel di desktop. */
export function BuyerSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <>
      <div
        aria-label={`Langkah ${current} dari 3`}
        role="img"
        className="mb-3 flex gap-1.5 lg:hidden"
      >
        {steps.map((label, i) => (
          <span
            key={label}
            className={cn(
              "h-1 flex-1 rounded-full",
              i < current ? "bg-primary" : "bg-border",
            )}
          />
        ))}
      </div>
      <ol
        aria-label={`Langkah ${current} dari 3`}
        className="mt-3 hidden max-w-200 lg:flex"
      >
        {steps.map((label, i) => {
          const step = i + 1;
          const done = step < current;
          const active = step === current;
          return (
            <li
              key={label}
              aria-current={active ? "step" : undefined}
              className="flex flex-1 flex-col gap-2"
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full border-2",
                    done && "bg-foreground border-foreground text-card",
                    active && "bg-primary border-primary",
                    !done && !active && "border-input bg-card",
                  )}
                >
                  {done && <CheckIcon className="size-3.5" strokeWidth={3} />}
                </span>
                {step < steps.length && (
                  <span
                    className={cn(
                      "h-0.5 flex-1 rounded-full",
                      done ? "bg-foreground" : "bg-input",
                    )}
                  />
                )}
              </div>
              <span
                className={cn(
                  "text-body-sm font-bold",
                  active && "text-primary",
                  !done && !active && "text-foreground-secondary font-semibold",
                )}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </>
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
  plain = false,
  className,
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
  /** Tanpa bingkai kartu, untuk dipakai di dalam kartu lain (mis. `TotalBar` desktop). */
  plain?: boolean;
  className?: string;
}) {
  const Wrapper = plain ? "div" : Card;
  return (
    <Wrapper
      className={cn(
        "flex flex-col gap-2.5 lg:gap-3",
        !plain && "p-4 lg:p-6",
        className,
      )}
    >
      <h2 className="text-title lg:text-h5">{title}</h2>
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
    </Wrapper>
  );
}
