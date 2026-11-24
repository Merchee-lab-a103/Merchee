"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ApiState<T> = {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  /** Muat ulang, mis. setelah simpan. Data lama tetap tampil selama memuat. */
  reload: () => void;
};

/**
 * Ambil data saat komponen dimuat. `key` mewakili sumber data (mis. `products:${poId}`);
 * ganti key = ambil ulang, `null` = jangan ambil dulu.
 */
export function useApi<T>(
  key: string | null,
  fetcher: () => Promise<T>,
): ApiState<T> {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    version: number;
    data?: T;
    error?: unknown;
  } | null>(null);

  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (key === null) return;
    let active = true;
    fetcherRef.current().then(
      (data) => active && setResult({ key, version, data }),
      (error) => active && setResult({ key, version, error }),
    );
    return () => {
      active = false;
    };
  }, [key, version]);

  const sameKey = key !== null && result?.key === key;
  const done = sameKey && result.version === version;
  return {
    data: sameKey ? result.data : undefined,
    error: done ? result.error : undefined,
    loading: key !== null && !done,
    reload: useCallback(() => setVersion((v) => v + 1), []),
  };
}
