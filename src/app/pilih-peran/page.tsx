"use client";

import { useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightIcon,
  PackageIcon,
  ShoppingBagIcon,
  StoreIcon,
} from "lucide-react";

import { PublicShell, SignedInAs } from "@/components/public-shell";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { useSession } from "@/lib/auth-client";
import { addRole, type Role } from "@/lib/auth-redirect";
import { cn } from "@/lib/utils";

const roles = [
  {
    role: "PIC",
    title: "Buka PO",
    subtitle: "PIC merch",
    cta: "Masuk sebagai PIC",
    href: "/dashboard",
    icon: PackageIcon,
  },
  {
    role: "BUYER",
    title: "Lihat pesanan",
    subtitle: "Beli dan lacak merch",
    cta: "Masuk sebagai pembeli",
    href: "/pesanan",
    icon: ShoppingBagIcon,
  },
  {
    role: "VENDOR",
    title: "Terima pesanan",
    subtitle: "Vendor merch",
    cta: "Masuk sebagai vendor",
    href: "/vendor",
    icon: StoreIcon,
    sprint2: true,
  },
] as const;

// Garis biru tebal: saat dihover, difokus pakai keyboard, atau sudah dipilih
const active =
  "not-disabled:hover:border-primary not-disabled:hover:ring-1 not-disabled:hover:ring-primary not-disabled:hover:shadow-card-raised focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary data-selected:border-primary data-selected:ring-1 data-selected:ring-primary data-selected:shadow-card-raised";

export default function PilihPeranPage() {
  const router = useRouter();
  const email = useSession().data?.user.email;
  const [chosen, setChosen] = useState<Role | null>(null);

  // Halaman cuma disembunyikan saat pindah (cacheComponents), jadi reset pilihan
  // supaya kartu bisa diklik lagi waktu kembali.
  useLayoutEffect(() => () => setChosen(null), []);

  async function choose(role: Role, href: string) {
    if (chosen) return;
    setChosen(role);
    try {
      await addRole(role); // menambah peran, bukan mengganti
      router.push(href);
    } catch {
      setChosen(null);
      toast.add({ title: "Gagal memilih peran. Coba lagi.", type: "error" });
    }
  }

  return (
    <PublicShell email={email}>
      <main className="mx-auto flex w-full max-w-280 flex-col gap-4 sm:items-center sm:gap-8">
        <div
          className={`motion-safe:animate-in fade-in slide-in-from-bottom-4 fill-mode-both flex flex-col gap-3 pt-3 duration-700 ease-out sm:pt-4`}
        >
          <h1 className="text-[34px] leading-[1.08] font-extrabold tracking-[-0.035em] sm:text-center sm:text-[48px]">
            Kamu mau ngapain?
          </h1>
          {email && <SignedInAs email={email} className="sm:hidden" />}
        </div>

        <ul className="grid w-full gap-3.5 sm:grid-cols-3 sm:gap-5">
          {roles.map((r, i) => {
            const sprint2 = "sprint2" in r;
            const selected = chosen === r.role;
            return (
              <li
                key={r.role}
                className="motion-safe:animate-in fade-in slide-in-from-bottom-4 fill-mode-both duration-700 ease-out"
                style={{ animationDelay: `${150 + i * 100}ms` }} // masuk satu per satu
              >
                <button
                  type="button"
                  // kartu lain dinonaktifkan selama peran yang dipilih diproses
                  disabled={sprint2 || (chosen !== null && !selected)}
                  data-selected={selected || undefined}
                  onClick={() => choose(r.role, r.href)}
                  className={cn(
                    "bg-card shadow-card flex h-full w-full items-center gap-4 rounded-[22px] border p-5 text-left transition-[transform,border-color,box-shadow] outline-none not-disabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-70 sm:flex-col sm:items-start sm:gap-4.5 sm:rounded-2xl sm:p-7",
                    active,
                  )}
                >
                  <span className="bg-accent text-accent-foreground flex size-13 shrink-0 items-center justify-center rounded-lg sm:size-14">
                    <r.icon className="size-6" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:gap-1.5">
                    <span className="text-h5 sm:text-h4 flex items-center gap-2">
                      {r.title}
                      {sprint2 && <Badge variant="outline">Sprint 2</Badge>}
                    </span>
                    <span className="text-body-sm text-foreground-secondary sm:text-body">
                      {r.subtitle}
                    </span>
                  </span>
                  {!sprint2 && (
                    <>
                      <span className="text-body text-accent-foreground hidden font-bold sm:mt-auto sm:block">
                        {r.cta} →
                      </span>
                      <ArrowRightIcon className="text-accent-foreground size-5 shrink-0 sm:hidden" />
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </main>
    </PublicShell>
  );
}
