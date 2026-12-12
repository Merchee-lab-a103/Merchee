"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { safeCallback } from "@/lib/auth-redirect";
import type { demoAccounts } from "@/lib/demo";
import { useSignOut } from "@/lib/use-sign-out";

export function DemoLogin() {
  const callbackUrl = safeCallback(useSearchParams().get("callbackUrl"));
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function login(role: keyof typeof demoAccounts) {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch("/api/auth/sign-in/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!response.ok) throw new Error("Demo sign-in failed");
      const { redirectTo } = await response.json();
      const destination =
        role === "BUYER" && /^\/pesanan(?:[?#]|$)/.test(callbackUrl)
          ? callbackUrl
          : redirectTo;
      window.location.assign(destination);
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <div className="grid gap-3">
      <p className="text-body-sm text-foreground-secondary">
        Perubahan di demo ini terlihat oleh semua reviewer. Gunakan data fiktif.
      </p>
      {failed && <p role="alert">Gagal masuk ke demo. Coba lagi.</p>}
      <Button size="lg" disabled={pending} onClick={() => login("PIC")}>
        Masuk sebagai PIC Demo
      </Button>
      <Button
        size="lg"
        variant="secondary"
        disabled={pending}
        onClick={() => login("BUYER")}
      >
        Masuk sebagai Pembeli Demo
      </Button>
      <Button
        size="lg"
        variant="secondary"
        disabled={pending}
        onClick={() => login("VENDOR")}
      >
        Masuk sebagai Vendor Demo
      </Button>
    </div>
  );
}

export function DemoSignOut() {
  const { logout, pending } = useSignOut();

  return (
    <Button variant="outline" disabled={pending} onClick={logout}>
      Keluar
    </Button>
  );
}
