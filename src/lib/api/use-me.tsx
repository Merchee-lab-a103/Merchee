"use client";

import { createContext, use } from "react";

import { getMe } from "@/lib/api/endpoints";
import type { Me } from "@/lib/api/types";
import { useApi, type ApiState } from "@/lib/api/use-api";

const MeContext = createContext<ApiState<Me> | null>(null);

export function MeProvider({ children }: { children: React.ReactNode }) {
  const me = useApi("me", getMe);
  return <MeContext value={me}>{children}</MeContext>;
}

export function useMe() {
  const me = use(MeContext);
  if (!me) throw new Error("useMe harus dipakai di dalam <MeProvider>.");
  return me;
}
