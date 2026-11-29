"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FactoryIcon } from "lucide-react";

import { PhaseSteps } from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { usePo } from "../po-context";

/**
 * Tahap 4 "Produksi": baru tempatnya. Isi (pembayaran per vendor, barang datang,
 * tahap produksi) menyusul di Sprint 2.
 */
export function ProductionPlaceholder() {
  const { po } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;
  const steps = [
    undefined,
    `${base}/pesanan`,
    `${base}/rekap`,
    `${base}/produksi`,
  ];

  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  return (
    <div className="flex flex-1 flex-col gap-3.5 md:gap-5">
      <header className="flex flex-col gap-3 md:gap-5">
        <div className="flex flex-col gap-2">
          <p className="text-label text-foreground-secondary hidden font-semibold md:block">
            <Link href="/dashboard" className="hover:underline">
              PO saya
            </Link>{" "}
            / {po.title}
          </p>
          <h1 className="md:text-h1 text-[22px] leading-[1.15] font-extrabold tracking-[-0.03em]">
            {po.title}
          </h1>
          <p>
            <Badge className="bg-foreground text-primary-foreground">
              Ditutup
            </Badge>
          </p>
        </div>
        <PhaseSteps current={4} hrefs={steps} className="md:hidden" />
        <PhaseSteps
          current={4}
          large
          hrefs={steps}
          className="hidden md:flex"
        />
      </header>

      <section className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-14 text-center">
        <span className="bg-accent text-primary flex size-14 items-center justify-center rounded-full">
          <FactoryIcon className="size-6" />
        </span>
        <Badge variant="info">Sprint 2</Badge>
        <h2 className="text-h5 md:text-h4">
          Halaman produksi hadir di Sprint 2
        </h2>
        <p className="text-body-sm text-foreground-secondary max-w-110">
          Tahap ini dibuka setelah fitur akun vendor tersedia. Nanti di sini
          kamu bisa memantau produksi tiap vendor, membayar pelunasan, dan
          mencatat barang yang sudah datang.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href={`${base}/rekap`} />}
          >
            Kembali ke rekap &amp; kirim
          </Button>
          {/* Sprint 1: produksi belum dipantau di sini, jadi pembagian langsung bisa dibuka. */}
          <Button
            nativeButton={false}
            render={<Link href={`${base}/pembagian`} />}
          >
            Lanjut ke pembagian →
          </Button>
        </div>
      </section>
    </div>
  );
}
