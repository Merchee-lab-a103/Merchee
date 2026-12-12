"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { signOut } from "@/lib/auth-client";

/** Sama seperti tombol keluar portal vendor: link di HP, tombol kecil di desktop. */
export function SignOutButton() {
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      const { error } = await signOut();
      if (error) throw error;
      // Muat ulang supaya halaman yang butuh login tidak tersisa di cache.
      window.location.replace(new URL("/login", window.location.origin).href);
    } catch {
      setPending(false);
      toast.add({ title: "Gagal keluar. Coba lagi.", type: "error" });
    }
  }

  return (
    <>
      <Button
        variant="link"
        className="text-body-sm lg:hidden"
        disabled={pending}
        onClick={logout}
      >
        Keluar
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="hidden lg:inline-flex"
        disabled={pending}
        onClick={logout}
      >
        Keluar
      </Button>
    </>
  );
}
