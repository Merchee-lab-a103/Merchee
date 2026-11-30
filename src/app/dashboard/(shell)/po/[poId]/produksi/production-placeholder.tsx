"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FactoryIcon } from "lucide-react";

import { PhaseSteps, phaseHrefs } from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  getProduction,
  recordArrivals,
  startProduction,
} from "@/lib/api/endpoints";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { usePo } from "../po-context";

/**
 * Tahap 5 "Produksi": baru tempatnya. Isi (pembayaran per vendor, barang datang,
 * tahap produksi) menyusul di Sprint 2.
 */
export function ProductionPlaceholder() {
  const { po, reload } = usePo();
  const router = useRouter();
  const base = `/dashboard/po/${po.id}`;
  const steps = phaseHrefs(po.id);
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    if (po.status === "DRAFT") router.replace(`${base}/barang`);
    else if (po.status === "OPEN") router.replace(`${base}/pesanan`);
  }, [po.status, base, router]);

  // Sprint 1 belum ada pencatatan barang datang, padahal BE baru membuka
  // pembagian setelah semua barang datang. Jadi tombol ini memulai produksi
  // (kalau belum) dan menandai semua barang datang lengkap sesuai pesanan.
  async function continueToDistribution() {
    if (po.status === "COMPLETED" || po.currentStep >= 5) {
      router.push(`${base}/pembagian`);
      return;
    }
    setMarking(true);
    try {
      const production = await getProduction(po.id);
      if (!production.productionStartedAt) {
        if (!production.allVendorsSent) {
          toast.add({
            title: "Kirim pesanan ke semua vendor dulu",
            type: "error",
          });
          return;
        }
        await startProduction(po.id);
      }
      const items = production.arrivalChecklist
        .filter((row) => row.receivedQty === null)
        .map((row) => ({
          productId: row.productId,
          variantKey: row.variantKey,
          receivedQty: row.promisedQty,
          shortages: [],
        }));
      if (items.length) await recordArrivals(po.id, items);
      reload();
      router.push(`${base}/pembagian`);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(continueToDistribution);
    } finally {
      setMarking(false);
    }
  }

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
        <PhaseSteps current={5} hrefs={steps} className="md:hidden" />
        <PhaseSteps
          current={5}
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
            render={<Link href={`${base}/bayar-vendor`} />}
          >
            Kembali ke bayar vendor
          </Button>
          <Button disabled={marking} onClick={continueToDistribution}>
            {marking ? "Menandai barang datang…" : "Lanjut ke pembagian →"}
          </Button>
        </div>
        {po.status === "CLOSED" && po.currentStep < 5 && (
          <p className="text-caption text-muted-foreground max-w-110">
            Semua barang akan ditandai sudah datang lengkap sesuai pesanan.
          </p>
        )}
      </section>
    </div>
  );
}
