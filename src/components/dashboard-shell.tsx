"use client";

import {
  Suspense,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LogOutIcon,
  MenuIcon,
  PackageIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SettingsIcon,
  StoreIcon,
  XIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useMe } from "@/lib/api/use-me";
import { signOut } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const VENDOR = "/dashboard/vendor";

// Pengaturan belum ada halamannya, jadi tampil tapi belum bisa diklik.
const menu = [
  { label: "PO saya", href: "/dashboard", icon: PackageIcon },
  { label: "Vendor", href: VENDOR, icon: StoreIcon },
  { label: "Pengaturan", icon: SettingsIcon },
] as const;

// Status sidebar kecil (ikon saja) disimpan di localStorage.
const COLLAPSED_KEY = "merchee:sidebar-collapsed";

function subscribeCollapsed(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function useCollapsed() {
  const collapsed = useSyncExternalStore(
    subscribeCollapsed,
    () => localStorage.getItem(COLLAPSED_KEY) === "1",
    () => false,
  );
  function toggle() {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "0" : "1");
    // Event "storage" tidak jalan di tab yang sama, jadi dikirim manual.
    window.dispatchEvent(new StorageEvent("storage"));
  }
  return [collapsed, toggle] as const;
}

/** Kerangka halaman PIC: sidebar di desktop, header + menu kiri atas di HP. */
export function DashboardShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, toggleCollapsed] = useCollapsed();

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside
        className={cn(
          "bg-card sticky top-0 hidden h-dvh shrink-0 flex-col gap-7 border-r py-6 md:flex",
          collapsed ? "w-19 items-center px-3" : "w-61 px-4",
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between gap-2",
            collapsed ? "flex-col" : "pl-2",
          )}
        >
          <Brand iconOnly={collapsed} />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={collapsed ? "Lebarkan menu" : "Kecilkan menu"}
            title={collapsed ? "Lebarkan menu" : "Kecilkan menu"}
            className="text-foreground-secondary rounded-md"
            onClick={toggleCollapsed}
          >
            {collapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
          </Button>
        </div>
        <Nav iconOnly={collapsed} />
        <Account iconOnly={collapsed} className="mt-auto" />
      </aside>

      <header className="bg-card sticky top-0 z-40 flex items-center gap-2.5 border-b px-4 py-2.5 md:hidden">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Buka menu"
          className="bg-muted rounded-md"
          onClick={() => setMenuOpen(true)}
        >
          <MenuIcon />
        </Button>
        <Brand size="sm" />
        <Avatar className="ml-auto" />
      </header>

      <Drawer open={menuOpen} onOpenChange={setMenuOpen} swipeDirection="left">
        <DrawerContent className="p-3.5 data-[swipe-axis=x]:[--drawer-content-width:312px]">
          <div className="flex h-full w-full flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <DrawerTitle render={<div />}>
                <Brand size="sm" className="px-0.5" />
              </DrawerTitle>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Tutup menu"
                className="bg-muted rounded-md"
                onClick={() => setMenuOpen(false)}
              >
                <XIcon />
              </Button>
            </div>
            <Nav mobile onNavigate={() => setMenuOpen(false)} />
            <Account mobile className="mt-auto" />
          </div>
        </DrawerContent>
      </Drawer>

      <main className="flex min-w-0 flex-1 flex-col bg-[linear-gradient(180deg,var(--ring)_0%,var(--background)_27%)] px-4 pt-4.5 pb-6 md:px-9 md:pt-8 md:pb-12">
        {children}
      </main>
    </div>
  );
}

function Brand({
  size = "md",
  iconOnly = false,
  className,
}: {
  size?: "sm" | "md";
  iconOnly?: boolean;
  className?: string;
}) {
  const px = size === "sm" ? 28 : 32;
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <Image
        src="/logo.svg"
        alt=""
        width={px}
        height={px}
        className="rounded-sm"
      />
      <span
        className={cn(
          "font-extrabold tracking-[-0.02em]",
          size === "sm" ? "text-[18px]" : "text-[21px]",
          iconOnly && "sr-only",
        )}
      >
        Merchee
      </span>
    </div>
  );
}

type NavProps = {
  mobile?: boolean;
  iconOnly?: boolean;
  onNavigate?: () => void;
};

// usePathname menunggu param dinamis (mis. poId) saat prerender, jadi dibungkus Suspense;
// sementara itu "PO saya" yang ditandai aktif.
function Nav(props: NavProps) {
  return (
    <Suspense fallback={<NavList {...props} pathname="/dashboard" />}>
      <CurrentNav {...props} />
    </Suspense>
  );
}

function CurrentNav(props: NavProps) {
  return <NavList {...props} pathname={usePathname()} />;
}

function NavList({
  mobile = false,
  iconOnly = false,
  onNavigate,
  pathname,
}: NavProps & { pathname: string }) {
  const onVendor = pathname.startsWith(VENDOR);
  return (
    <nav
      className={cn(
        "flex flex-col gap-1",
        mobile && "mt-1.5 gap-1.5 border-b pb-3",
      )}
    >
      {menu.map((item) => {
        const className = cn(
          "flex items-center gap-2.5 rounded-md px-3 py-[11px] text-body-sm font-semibold text-foreground-secondary",
          mobile && "rounded-[14px] px-3.5 py-3 text-body-lg text-foreground",
          iconOnly && "size-11 justify-center p-0",
        );
        const content = (
          <>
            {!mobile && <item.icon className="size-4.5" />}
            <span className={cn(iconOnly && "sr-only")}>{item.label}</span>
          </>
        );
        const title = iconOnly ? item.label : undefined;
        if (!("href" in item))
          return (
            <span
              key={item.label}
              aria-disabled
              title={title}
              className={className}
            >
              {content}
            </span>
          );
        // Halaman PO ikut menu "PO saya"; Cari vendor ikut menu "Vendor".
        const active = (item.href === VENDOR) === onVendor;
        return (
          <Link
            key={item.label}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={title}
            className={cn(
              className,
              active && "bg-accent text-accent-foreground font-bold",
              active && mobile && "font-extrabold",
            )}
          >
            {content}
          </Link>
        );
      })}
    </nav>
  );
}

function initialOf(name: string | undefined) {
  return name?.trim().charAt(0).toUpperCase() ?? "";
}

function Avatar({
  size = "sm",
  className,
  "aria-label": label,
}: {
  size?: "sm" | "md";
  className?: string;
  "aria-label"?: string;
}) {
  const { data: me } = useMe();
  return (
    <span
      aria-hidden={!label}
      aria-label={label}
      title={label}
      className={cn(
        "text-accent-foreground flex shrink-0 items-center justify-center rounded-full bg-[#c9d8ff] font-extrabold",
        size === "sm" ? "text-body-sm size-9" : "text-body-lg size-10",
        className,
      )}
    >
      {initialOf(me?.name)}
    </span>
  );
}

function Account({
  mobile = false,
  iconOnly = false,
  className,
}: {
  mobile?: boolean;
  iconOnly?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { data: me } = useMe();
  if (!me) return null;

  async function logout() {
    await signOut();
    router.replace("/login");
  }

  const logoutButton = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Keluar"
      title="Keluar"
      className="text-foreground-secondary shrink-0 rounded-md"
      onClick={logout}
    >
      <LogOutIcon className="size-4.5" />
    </Button>
  );

  if (iconOnly)
    return (
      <div className={cn("flex flex-col items-center gap-2", className)}>
        <Avatar aria-label={me.name} />
        {logoutButton}
      </div>
    );

  return (
    <div
      className={cn(
        "bg-muted flex items-center gap-2.5 rounded-[14px] p-3",
        mobile && "gap-3 rounded-lg px-3.5",
        className,
      )}
    >
      <Avatar size={mobile ? "md" : "sm"} />
      <div className="text-label min-w-0 flex-1">
        <p
          className={cn(
            "truncate font-bold",
            mobile && "text-body font-extrabold",
          )}
        >
          {me.name}
        </p>
        <p className={cn("text-muted-foreground", mobile && "text-caption")}>
          {me.organizations[0]?.name ?? "Belum ada organisasi"}
        </p>
      </div>
      {mobile ? (
        <Button variant="link" className="text-body-sm" onClick={logout}>
          Keluar
        </Button>
      ) : (
        logoutButton
      )}
    </div>
  );
}
