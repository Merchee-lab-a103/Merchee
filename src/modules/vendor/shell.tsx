"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { LogOutIcon, XIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { toast } from "@/components/ui/toast";
import { signOut } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const menu = [
  { section: "pesanan", title: "Pesanan", icon: "orders" },
  { section: "penawaran", title: "Penawaran", icon: "quotes" },
  { section: "ketersediaan", title: "Ketersediaan", icon: "availability" },
];

function VendorSignOut({ mobile = false }: { mobile?: boolean }) {
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      const { error } = await signOut();
      if (error) throw error;
      window.location.replace(new URL("/login", window.location.origin).href);
    } catch {
      setPending(false);
      toast.add({ title: "Gagal keluar. Coba lagi.", type: "error" });
    }
  }

  return (
    <Button
      type="button"
      variant={mobile ? "link" : "ghost"}
      size={mobile ? "default" : "icon-sm"}
      aria-label="Keluar"
      title="Keluar"
      className={
        mobile
          ? "text-body-sm"
          : "text-foreground-secondary shrink-0 rounded-md"
      }
      disabled={pending}
      onClick={logout}
    >
      {mobile ? "Keluar" : <LogOutIcon className="size-4.5" />}
    </Button>
  );
}

function Brand({
  mobile = false,
  invitation = false,
}: {
  mobile?: boolean;
  invitation?: boolean;
}) {
  const size = mobile ? 28 : invitation ? 34 : 32;
  const logo = mobile ? "mobile" : invitation ? "invitation" : "desktop";
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Image
        src={`/vendor/logo-${logo}.svg`}
        alt=""
        width={size}
        height={size}
      />
      <span
        className={cn(
          "font-extrabold tracking-[-0.02em]",
          mobile ? "text-[18px]" : "text-[21px]",
        )}
      >
        Merchee
      </span>
      {(!mobile || invitation) && (
        <Badge
          variant={invitation ? "outline" : "info"}
          className={cn(
            "h-auto px-2.25 py-0.5 text-[11px]",
            invitation && "md:text-accent-foreground md:border-transparent",
          )}
        >
          Vendor
        </Badge>
      )}
    </div>
  );
}

export function VendorWelcome({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[linear-gradient(180deg,#c9d8ff,var(--ring)_18%,var(--background)_68%)] px-4 pt-3 pb-32 md:px-9 md:pt-7 md:pb-12">
      <header className="mx-auto flex w-full max-w-280 items-start justify-between gap-2">
        <div>
          <div className="md:hidden">
            <Brand mobile invitation />
          </div>
          <div className="hidden md:block">
            <Brand invitation />
          </div>
        </div>
        <VendorSignOut mobile />
      </header>
      <main className="mx-auto mt-7 w-full max-w-280 md:mt-9">{children}</main>
    </div>
  );
}

export function VendorShell({
  section,
  account,
  openQuotes,
  children,
}: {
  section: string;
  account: { name: string; city: string };
  openQuotes: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const initial =
    Array.from(account.name.trim())[0]?.toLocaleUpperCase("id-ID") ?? "V";
  const avatar = (
    <span
      aria-hidden="true"
      className="text-accent-foreground flex size-9 shrink-0 items-center justify-center rounded-full bg-[#c9d8ff] text-sm font-extrabold"
    >
      {initial}
    </span>
  );
  function accountCard(mobile = false) {
    return (
      <div
        className={cn(
          "bg-muted mt-auto flex items-center gap-2.5 rounded-[14px] p-3",
          section === "profil" && "bg-accent",
          mobile && "gap-3 rounded-lg px-3.5",
        )}
      >
        <Link
          href="/vendor/profil"
          aria-current={section === "profil" ? "page" : undefined}
          onClick={() => setOpen(false)}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2.5 rounded-sm hover:underline",
            mobile && "gap-3",
          )}
        >
          {avatar}
          <span className="text-label min-w-0">
            <strong
              className={cn(
                "block truncate",
                mobile && "text-body font-extrabold",
              )}
            >
              {account.name}
            </strong>
            <span
              className={cn(
                "text-muted-foreground block truncate",
                mobile && "text-caption",
              )}
            >
              {account.city}
            </span>
          </span>
        </Link>
        <VendorSignOut mobile={mobile} />
      </div>
    );
  }
  function navigation() {
    return (
      <nav aria-label="Menu vendor" className="grid w-full gap-1">
        {menu.map((item) => {
          const active = item.section === section;
          return (
            <Link
              key={item.section}
              href={`/vendor/${item.section}`}
              aria-current={active ? "page" : undefined}
              onClick={() => setOpen(false)}
              className="text-body-sm text-foreground-secondary hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground flex items-center gap-2.5 rounded-md px-3 py-2.75 font-semibold aria-[current=page]:font-bold"
            >
              <Image
                alt=""
                src={`/vendor/${item.icon}${active ? "-active" : ""}.svg`}
                width={18}
                height={18}
              />
              <span className="grow">{item.title}</span>
              {item.section === "penawaran" && openQuotes > 0 && (
                <Badge
                  className="h-5.5 min-w-5.5 justify-center px-1.5"
                  aria-label={`${openQuotes} permintaan terbuka`}
                >
                  {openQuotes}
                </Badge>
              )}
            </Link>
          );
        })}
      </nav>
    );
  }
  return (
    <div className="min-h-dvh md:flex">
      <aside className="bg-card sticky top-0 hidden h-dvh w-61 shrink-0 flex-col gap-7 border-r px-4 py-6 md:flex">
        <div className="px-2">
          <Brand />
        </div>
        {navigation()}
        {accountCard()}
      </aside>
      <header className="bg-card sticky top-0 z-40 flex items-center gap-2.5 border-b px-4 py-2.5 md:hidden">
        <Drawer open={open} onOpenChange={setOpen} swipeDirection="left">
          <DrawerTrigger
            aria-label="Buka menu vendor"
            render={
              <Button
                variant="ghost"
                size="icon"
                className="bg-muted rounded-md"
              />
            }
          >
            <Image src="/vendor/menu.svg" alt="" width={20} height={20} />
          </DrawerTrigger>
          <DrawerContent className="p-4 data-[swipe-axis=x]:[--drawer-content-width:304px]">
            <div className="flex h-full w-full flex-col gap-5">
              <div className="flex items-center justify-between">
                <DrawerTitle render={<div />}>
                  <Brand mobile />
                </DrawerTitle>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Tutup menu"
                  onClick={() => setOpen(false)}
                >
                  <XIcon />
                </Button>
              </div>
              {navigation()}
              {accountCard(true)}
            </div>
          </DrawerContent>
        </Drawer>
        <Brand mobile />
        <Link
          href="/vendor/profil"
          aria-label="Profil vendor"
          className="ml-auto rounded-full"
        >
          {avatar}
        </Link>
      </header>
      <main className="min-w-0 flex-1 bg-[linear-gradient(180deg,var(--ring),var(--background)_240px)]">
        <div className="mx-auto grid w-full max-w-[1440px] min-w-0 content-start gap-3.5 px-4 pt-4 pb-[calc(10rem+env(safe-area-inset-bottom))] md:gap-5.5 md:px-9 md:pt-7 md:pb-12">
          {children}
        </div>
      </main>
    </div>
  );
}
