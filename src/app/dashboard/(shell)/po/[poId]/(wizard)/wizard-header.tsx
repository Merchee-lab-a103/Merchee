"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeftIcon, CheckIcon } from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { PhaseSteps } from "@/components/phase-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import {
  getPo,
  listPaymentProviders,
  listProducts,
  publishPo,
} from "@/lib/api/endpoints";
import type { PublishMissingItem } from "@/lib/api/types";
import { toLocalInput } from "@/lib/format";
import {
  checkAccountName,
  checkAccountNumber,
  checkQrUrl,
  nowLocal,
  scheduleErrors,
} from "@/lib/po-rules";
import { toast } from "@/components/ui/toast";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { usePo } from "../po-context";

const steps = [
  { slug: "barang", tab: "Barang", short: "Barang", next: "Lanjut ke paket →" },
  {
    slug: "paket",
    tab: "Paket",
    short: "Paket",
    next: "Lanjut ke bidang & tanggal →",
  },
  {
    slug: "bidang",
    tab: "Bidang & tanggal",
    short: "Bidang",
    next: "Lanjut ke vendor →",
  },
  { slug: "vendor", tab: "Vendor", short: "Vendor", next: null },
] as const;

type Step = (typeof steps)[number];

/** PO umum tidak punya bidang, jadi langkah ketiga cukup tanggal dan pembayaran. */
function stepText(step: Step, general: boolean) {
  if (!general) return step;
  if (step.slug === "bidang")
    return { ...step, tab: "Tanggal & pembayaran", short: "Tanggal" };
  if (step.slug === "paket")
    return { ...step, next: "Lanjut ke tanggal & pembayaran →" };
  return step;
}

// Label data yang kurang saat publish ditolak server.
const missingLabel: Record<PublishMissingItem, string> = {
  productsOrPackages: "Barang & paket",
  orderDeadline: "Batas pesan & bayar",
  sizeChangeDeadline: "Batas ganti ukuran",
  distributionDate: "Tanggal pembagian",
  paymentMethods: "Metode pembayaran",
  subsections: "Bidang",
};

/** Daftar yang belum beres di satu langkah, dicek dari data terbaru di server. */
async function stepProblems(
  slug: (typeof steps)[number]["slug"],
  poId: string,
) {
  if (slug === "paket" || slug === "vendor") return [];
  const po = await getPo(poId);
  if (slug === "barang")
    return po.catalogSummary.productCount
      ? []
      : ["Tambah minimal satu barang."];

  const problems: string[] = [];
  if (po.publishReadiness.missingItems.includes("subsections"))
    problems.push("Simpan minimal satu bidang.");
  const { orderDeadline, sizeChangeDeadline, distributionDate } = po.schedule;
  if (!orderDeadline || !sizeChangeDeadline || !distributionDate)
    problems.push(
      "Isi batas pesan & bayar, batas ganti ukuran, dan tanggal pembagian.",
    );
  else {
    const errors = scheduleErrors(
      {
        order: toLocalInput(orderDeadline),
        sizeChange: toLocalInput(sizeChangeDeadline),
        distribution: toLocalInput(distributionDate, false),
      },
      nowLocal(),
    );
    if (Object.values(errors).some(Boolean))
      problems.push("Perbaiki tanggal yang ditandai merah.");
  }
  if (!po.paymentMethods.length)
    problems.push("Tambah minimal satu metode pembayaran.");
  else {
    const providers = await listPaymentProviders();
    const invalid = po.paymentMethods.some((m) => {
      const type = providers.find((p) => p.code === m.providerCode)?.type;
      return (
        checkAccountNumber(type, m.accountNumber) ||
        checkAccountName(m.accountName) ||
        (type === "QRIS" && checkQrUrl(m.qrUrl ?? ""))
      );
    });
    if (invalid)
      problems.push("Perbaiki metode pembayaran yang ditandai merah.");
  }
  return problems;
}

/** Langkah pertama di rentang [from, to) yang belum beres. */
async function firstIncomplete(from: number, to: number, poId: string) {
  for (let i = from; i < to; i++) {
    const problems = await stepProblems(steps[i].slug, poId);
    if (problems.length) return { index: i, problems };
  }
  return null;
}

/** Slug langkah wizard pertama yang belum beres; kalau semua beres, langkah terakhir. */
export async function resumeStep(poId: string) {
  const incomplete = await firstIncomplete(0, steps.length - 1, poId);
  return steps[incomplete?.index ?? steps.length - 1].slug;
}

function toastIncomplete(index: number, problems: string[], general = false) {
  toast.add({
    title: `Langkah ${stepText(steps[index], general).tab} belum selesai`,
    description: problems.join(" "),
    type: "error",
  });
}

export function WizardHeader() {
  const { po, reload } = usePo();
  const router = useRouter();
  const pathname = usePathname();
  const [checking, setChecking] = useState(false);
  const base = `/dashboard/po/${po.id}`;
  const index = Math.max(
    0,
    steps.findIndex((s) => pathname.endsWith(`/${s.slug}`)),
  );
  const general = po.targetType === "GENERAL";
  const step = stepText(steps[index], general);
  const prev = index > 0 ? stepText(steps[index - 1], general) : undefined;
  const next = steps[index + 1];
  // Setelah PO dibuka, wizard hanya untuk dilihat. Header tetap sama; di langkah
  // terakhir "Buka PO" diganti tombol ke halaman Pesanan.
  const readOnly = po.status !== "DRAFT";

  // Boleh maju kalau langkah sebelumnya sudah beres. Mundur selalu boleh.
  async function go(target: number) {
    const href = `${base}/${steps[target].slug}`;
    // PO yang sudah dibuka tidak dicek lagi (mis. tanggal yang sudah lewat).
    if (readOnly || target <= index) return router.push(href);
    setChecking(true);
    try {
      const incomplete = await firstIncomplete(index, target, po.id);
      if (incomplete) {
        toastIncomplete(incomplete.index, incomplete.problems, general);
        if (incomplete.index !== index)
          router.push(`${base}/${steps[incomplete.index].slug}`);
        return;
      }
      reload();
      router.push(href);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(() => go(target));
    } finally {
      setChecking(false);
    }
  }

  const back = prev && (
    <Button
      variant="outline"
      nativeButton={false}
      render={<Link href={`${base}/${prev.slug}`} />}
      aria-label={prev.tab}
      className="size-13 px-0 md:size-auto md:px-5"
    >
      <ArrowLeftIcon className="md:size-4" />
      <span className="hidden md:inline">{prev.tab}</span>
    </Button>
  );
  const primary = next ? (
    <Button
      disabled={checking}
      onClick={() => go(index + 1)}
      className="h-13 flex-1 px-6 md:h-12 md:flex-none"
    >
      {step.next}
    </Button>
  ) : readOnly ? (
    <Button
      nativeButton={false}
      render={<Link href={`${base}/pesanan`} />}
      className="h-13 flex-1 px-6 md:h-12 md:flex-none"
    >
      Lanjut ke pesanan →
    </Button>
  ) : (
    <PublishButton />
  );

  return (
    <>
      <header className="flex flex-col gap-3 md:gap-5.5">
        <div className="flex items-end justify-between gap-4">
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
              {/* Sama dengan header halaman PO lainnya. */}
              {po.status === "DRAFT" ? (
                <Badge variant="outline" className="h-6.5 px-3.25">
                  Draf
                </Badge>
              ) : po.status === "OPEN" ? (
                <Badge>Dibuka</Badge>
              ) : (
                <Badge className="bg-foreground text-primary-foreground">
                  {po.status === "COMPLETED" ? "Selesai" : "Ditutup"}
                </Badge>
              )}
            </p>
          </div>
          <div className="hidden gap-2.5 md:flex">
            {back}
            {primary}
          </div>
        </div>

        <PhaseSteps current={1} po={po} className="md:hidden" />
        <PhaseSteps current={1} large po={po} className="hidden md:flex" />

        <nav className="bg-card flex w-full rounded-full border p-1.25 md:w-fit">
          {steps
            .map((step) => stepText(step, general))
            .map((s, i) => (
              <Link
                key={s.slug}
                href={`${base}/${s.slug}`}
                onClick={(e) => {
                  if (i <= index) return;
                  e.preventDefault();
                  go(i);
                }}
                aria-current={i === index ? "step" : undefined}
                className={cn(
                  "text-body-sm flex flex-1 items-center justify-center gap-1 rounded-full px-3 py-2.25 whitespace-nowrap md:flex-none md:px-4.5",
                  i === index
                    ? "bg-foreground text-primary-foreground font-bold"
                    : "text-foreground-secondary font-semibold",
                )}
              >
                {i < index ? (
                  <CheckIcon className="size-3.5" strokeWidth={3} />
                ) : (
                  `${i + 1} `
                )}
                <span className="md:hidden">{s.short}</span>
                <span className="hidden md:inline">{s.tab}</span>
              </Link>
            ))}
        </nav>
        {readOnly && (
          <p className="text-body-sm text-foreground-secondary">
            {general
              ? po.status === "OPEN"
                ? "PO sudah dimulai, jadi barang, paket, dan vendor hanya bisa dilihat. Tanggal pembagian dan lokasi masih bisa diubah."
                : "PO sudah dimulai, jadi barang, paket, dan vendor hanya bisa dilihat."
              : po.status === "OPEN"
                ? "PO sudah dimulai, jadi barang, paket, dan vendor hanya bisa dilihat. Bidang baru masih bisa ditambah, tanggal pembagian dan lokasi masih bisa diubah."
                : "PO sudah dimulai, jadi barang, paket, bidang, dan vendor hanya bisa dilihat."}
          </p>
        )}
      </header>

      <BottomBar>
        {back}
        {primary}
      </BottomBar>
    </>
  );
}

function PublishButton() {
  const { po, reload } = usePo();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  // Yang kurang menurut server; tombol nonaktif sampai semuanya terisi.
  const missing = po.publishReadiness.missingItems;
  const missingId = useId();

  // Pakai pengecek yang sama dengan tombol Lanjut, untuk semua langkah sebelum Vendor.
  async function publish() {
    setSaving(true);
    try {
      const incomplete = await firstIncomplete(0, steps.length - 1, po.id);
      if (incomplete) {
        setSaving(false);
        toastIncomplete(
          incomplete.index,
          incomplete.problems,
          po.targetType === "GENERAL",
        );
        router.push(`/dashboard/po/${po.id}/${steps[incomplete.index].slug}`);
        return;
      }
      // Modal per pcs wajib.
      const products = await listProducts(po.id);
      if (products.some((p) => !p.costPerPiece || !p.vendorName)) {
        setSaving(false);
        toastIncomplete(
          steps.length - 1,
          ["Isi vendor dan modal per pcs untuk semua barang."],
          po.targetType === "GENERAL",
        );
        return;
      }
      await publishPo(po.id);
      // Muat ulang status PO supaya layar "PO sudah dibuka" tidak melihat status Draf lama.
      reload();
      router.push(`/dashboard/po/${po.id}/dibuka`);
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && e.status === 401) return;
      // Jaga-jaga kalau server menilai lain, mis. data diubah dari tab lain.
      if (e instanceof ApiError && e.code === "PUBLISH_NOT_READY") {
        const missing = (e.details.missingItems ?? []) as PublishMissingItem[];
        toast.add({
          title: "PO belum bisa dibuka",
          description: missing.map((m) => missingLabel[m]).join(", "),
          type: "error",
        });
        reload();
      } else toastSaveFailed(publish);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-stretch gap-1 md:flex-none md:items-end">
      <Button
        disabled={saving || missing.length > 0}
        onClick={publish}
        aria-describedby={missing.length ? missingId : undefined}
        className="h-13 px-6 md:h-12"
      >
        Buka PO &amp; bagikan link →
      </Button>
      {missing.length > 0 && (
        <p
          id={missingId}
          className="text-caption text-foreground-secondary text-center md:text-right"
        >
          Belum lengkap: {missing.map((m) => missingLabel[m]).join(", ")}
        </p>
      )}
    </div>
  );
}
