"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { EllipsisIcon } from "lucide-react";

import { PhaseSteps, phaseHrefs } from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";

import { usePo } from "./po-context";

/**
 * Header tahap Rekap dan Bayar vendor: judul, status, tombol di desktop,
 * dan menu ⋯ berisi `menu` di HP.
 */
export function ClosedHeader({
  phase,
  meta,
  actions,
  menu,
}: {
  phase: number;
  meta?: ReactNode;
  actions?: ReactNode;
  menu: ReactNode;
}) {
  const { po } = usePo();
  const [menuOpen, setMenuOpen] = useState(false);
  const steps = phaseHrefs(po.id);

  return (
    <header className="flex flex-col gap-3 md:gap-5">
      <div className="flex items-start justify-between gap-4 md:items-end">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-label text-foreground-secondary hidden font-semibold md:block">
            <Link href="/dashboard" className="hover:underline">
              PO saya
            </Link>{" "}
            / {po.title}
          </p>
          <h1 className="md:text-h1 text-[22px] leading-[1.15] font-extrabold tracking-[-0.03em]">
            {po.title}
          </h1>
          <p className="text-body-sm text-foreground-secondary flex flex-wrap items-center gap-2">
            <Badge className="bg-foreground text-primary-foreground">
              {po.status === "COMPLETED" ? "Selesai" : "Ditutup"}
            </Badge>
            {meta && <span>{meta}</span>}
          </p>
        </div>
        {actions && (
          <div className="hidden shrink-0 gap-2.5 md:flex">{actions}</div>
        )}
        <Button
          variant="outline"
          size="icon"
          aria-label="Menu PO"
          className="shrink-0 rounded-md md:hidden"
          onClick={() => setMenuOpen(true)}
        >
          <EllipsisIcon />
        </Button>
        <Drawer open={menuOpen} onOpenChange={setMenuOpen} showSwipeHandle>
          <DrawerContent>
            <div className="flex flex-col gap-2 px-4.5 pt-2 pb-6">
              <DrawerTitle className="text-h6 pb-1">{po.title}</DrawerTitle>
              {menu}
            </div>
          </DrawerContent>
        </Drawer>
      </div>
      <PhaseSteps current={phase} hrefs={steps} className="md:hidden" />
      <PhaseSteps
        current={phase}
        large
        hrefs={steps}
        className="hidden md:flex"
      />
    </header>
  );
}
