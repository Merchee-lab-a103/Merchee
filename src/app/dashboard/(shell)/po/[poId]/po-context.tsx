"use client";

import { createContext, use, type ReactNode } from "react";
import { useParams } from "next/navigation";

import { LoadError } from "@/components/load-failed";
import { Skeleton } from "@/components/ui/skeleton";
import { getPo } from "@/lib/api/endpoints";
import type { PoDetail } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";

type PoContextValue = {
  po: PoDetail;
  reload: () => void;
  /** Sedang memuat ulang; `po` masih data lama. */
  loading: boolean;
};

const PoContext = createContext<PoContextValue | null>(null);

/** Ambil detail PO sekali, lalu dibagikan ke semua halaman di bawah `/dashboard/po/[poId]`. */
export function PoProvider({ children }: { children: ReactNode }) {
  const { poId } = useParams<{ poId: string }>();
  const {
    data: po,
    error,
    loading,
    reload,
  } = useApi(`po:${poId}`, () => getPo(poId));

  if (error)
    return <LoadError error={error} title="PO gagal dimuat" onRetry={reload} />;
  if (!po) return <PageSkeleton />;
  return <PoContext value={{ po, reload, loading }}>{children}</PoContext>;
}

export function usePo() {
  const value = use(PoContext);
  if (!value) throw new Error("usePo harus dipakai di dalam <PoProvider>.");
  return value;
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-3.5 md:gap-5.5">
      <div className="flex flex-col gap-2.5">
        <Skeleton className="hidden h-3.5 w-40 rounded-full md:block" />
        <Skeleton className="h-6.5 w-68 rounded-[10px] md:h-9.5 md:w-105" />
        <Skeleton className="h-4.5 w-39 rounded-full md:h-5 md:w-60" />
      </div>
      <Skeleton className="h-6.5 w-full rounded-full md:h-9 md:w-115" />
      <ListSkeleton />
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div className="flex flex-col gap-2.5 md:max-w-235">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-28 rounded-lg md:h-19.5" />
      ))}
    </div>
  );
}
