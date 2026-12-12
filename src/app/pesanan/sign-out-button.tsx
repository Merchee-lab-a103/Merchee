"use client";

import { Button } from "@/components/ui/button";
import { useSignOut } from "@/lib/use-sign-out";

/** Sama seperti tombol keluar portal vendor: link di HP, tombol kecil di desktop. */
export function SignOutButton() {
  const { logout, pending } = useSignOut();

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
