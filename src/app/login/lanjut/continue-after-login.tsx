"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { toast } from "@/components/ui/toast";
import {
  addRole,
  roleFromDestination,
  safeCallback,
} from "@/lib/auth-redirect";

/**
 * Setelah login berhasil:
 * - datang dari link PO        → jadi pembeli, kembali ke PO itu
 * - datang dari undangan vendor → jadi vendor, lanjut ke undangan
 * - tanpa link                  → /pilih-peran
 */
export function ContinueAfterLogin() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const started = useRef(false); // cegah jalan dua kali di React Strict Mode (dev)

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const next = safeCallback(searchParams.get("next"));
    const role = roleFromDestination(next);

    if (!role) {
      router.replace(next);
      return;
    }

    addRole(role)
      .then(() => router.replace(next))
      .catch(() => {
        toast.add({ title: "Gagal masuk. Coba lagi.", type: "error" });
        router.replace(
          `/login?error=1&callbackUrl=${encodeURIComponent(next)}`,
        );
      });
  }, [router, searchParams]);

  return null;
}
