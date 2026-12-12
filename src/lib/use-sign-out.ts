"use client";

import { useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { signOut } from "@/lib/auth-client";
import { safeCallback } from "@/lib/auth-redirect";

export function useSignOut({ switchAccount = false } = {}) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);

  async function logout() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);

    try {
      const { data, error } = await signOut();
      if (error || !data?.success) throw new Error("Sign-out failed");

      const { origin, pathname, search } = window.location;
      const login = new URL("/login", origin);
      if (switchAccount) {
        login.searchParams.set("callbackUrl", safeCallback(pathname + search));
      }
      // Muat ulang dokumen agar cache rute dan state akun sebelumnya dibuang.
      window.location.replace(login.href);
    } catch {
      inFlight.current = false;
      setPending(false);
      toast.add({ title: "Gagal keluar. Coba lagi.", type: "error" });
    }
  }

  return { logout, pending };
}
