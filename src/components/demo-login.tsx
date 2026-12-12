"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-client";
import type { demoAccounts } from "@/lib/demo";

export function DemoLogin() {
  const callbackUrl = useSearchParams().get("callbackUrl");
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
        role === "BUYER" && callbackUrl === "/pesanan"
          ? "/pesanan"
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
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function logout() {
    setPending(true);
    setFailed(false);
    try {
      const { error } = await signOut();
      if (error) throw error;
      // Reload across the session boundary to discard cached authenticated routes.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <>
      {failed && <p role="alert">Gagal keluar. Coba lagi.</p>}
      <Button variant="outline" disabled={pending} onClick={logout}>
        Keluar
      </Button>
    </>
  );
}
