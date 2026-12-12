"use client";

import { createContext, use, useSyncExternalStore } from "react";

import { getMe } from "@/lib/api/endpoints";
import type { Me } from "@/lib/api/types";
import { useApi, type ApiState } from "@/lib/api/use-api";

const MeContext = createContext<ApiState<Me> | null>(null);

export function MeProvider({ children }: { children: React.ReactNode }) {
  const me = useApi("me", getMe);
  return <MeContext value={me}>{children}</MeContext>;
}

const noSubscribe = () => () => {};

export function useMe() {
  const me = use(MeContext);
  if (!me) throw new Error("useMe harus dipakai di dalam <MeProvider>.");
  // Provider ada di luar <Suspense>, jadi data bisa sudah datang sebelum isi Suspense
  // selesai hydrate. Tahan sampai komponen ini hydrate supaya sama dengan HTML server.
  const hydrated = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  return hydrated
    ? me
    : { ...me, data: undefined, error: undefined, loading: true };
}
