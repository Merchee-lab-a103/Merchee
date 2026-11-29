"use client";

import { useRef, useState } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";

import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { exportFinanceReport } from "@/lib/api/endpoints";
import type { Finance, ReportFormat, ReportSection } from "@/lib/api/types";
import { saveBlob } from "@/lib/files";
import { fileSize } from "@/lib/format";
import { cn } from "@/lib/utils";

type Step =
  | { kind: "choose" }
  | { kind: "preparing"; count: number }
  | {
      kind: "done";
      blob: Blob;
      fileName: string;
      count: number;
      format: ReportFormat;
    };

const formats: { key: ReportFormat; label: string; ext: string }[] = [
  { key: "XLSX", label: "Spreadsheet", ext: ".xlsx" },
  { key: "PDF", label: "PDF", ext: ".pdf" },
];

/**
 * Export laporan keuangan (hi-fi 37–39): pilih isi & format → menyiapkan → terunduh.
 * API hanya satu request tanpa info progres, jadi layar "menyiapkan" tidak menghitung per bagian.
 */
export function ExportReportDialog({
  poId,
  finance,
  orderCount,
  open,
  onOpenChange,
}: {
  poId: string;
  finance: Finance;
  orderCount?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const [sections, setSections] = useState<ReportSection[]>([
    "SUMMARY",
    "CASH_IN",
    "VENDOR_PAYMENTS",
  ]);
  const [format, setFormat] = useState<ReportFormat>("XLSX");
  const abort = useRef<AbortController | null>(null);

  const options: { key: ReportSection; label: string; hint?: string }[] = [
    {
      key: "SUMMARY",
      label: "Ringkasan keuangan",
      hint: "masuk, keluar, sisa",
    },
    {
      key: "CASH_IN",
      label: "Uang masuk per produk",
      hint: `${finance.cashInDetails.length} baris`,
    },
    {
      key: "VENDOR_PAYMENTS",
      label: "Bayar vendor + bukti",
      hint: `${finance.cashOutDetails.length} vendor`,
    },
    {
      key: "ALL_ORDERS",
      label: "Daftar semua pesanan",
      hint: orderCount === undefined ? undefined : `${orderCount} baris`,
    },
  ];

  function close() {
    abort.current?.abort();
    onOpenChange(false);
    setStep({ kind: "choose" });
  }

  async function run() {
    const controller = new AbortController();
    abort.current = controller;
    setStep({ kind: "preparing", count: sections.length });
    try {
      const file = await exportFinanceReport(
        poId,
        { sections, format },
        controller.signal,
      );
      // WBS: file terunduh otomatis begitu siap.
      saveBlob(file.blob, file.fileName);
      setStep({ kind: "done", ...file, count: sections.length, format });
    } catch (e) {
      setStep({ kind: "choose" });
      if (controller.signal.aborted) return;
      if (!(e instanceof ApiError && e.status === 401))
        toast.add({
          title: "Laporan gagal disiapkan. Coba lagi.",
          type: "error",
        });
    }
  }

  const toggle = (key: ReportSection) =>
    setSections((all) =>
      all.includes(key) ? all.filter((k) => k !== key) : [...all, key],
    );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      showClose={false}
      className="sm:max-w-100"
      title={
        step.kind === "preparing" ? (
          <span className="flex items-center gap-2.5">
            <Loader2Icon className="text-primary size-6 animate-spin" />
            Menyiapkan laporan
          </span>
        ) : step.kind === "done" ? (
          <span className="flex flex-col items-start gap-3">
            <span className="bg-accent text-primary flex size-11 items-center justify-center rounded-full">
              <CheckIcon className="size-5" strokeWidth={3} />
            </span>
            Laporan terunduh
          </span>
        ) : (
          "Export laporan"
        )
      }
    >
      {step.kind === "choose" && (
        <>
          <fieldset className="flex flex-col gap-1">
            <legend className="text-label mb-1 font-bold">Isi laporan</legend>
            {options.map((o) => {
              const checked = sections.includes(o.key);
              return (
                <button
                  key={o.key}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggle(o.key)}
                  className="focus-visible:ring-ring flex items-center gap-3 rounded-md py-2 text-left outline-none focus-visible:ring-4"
                >
                  <span
                    className={cn(
                      "flex size-5.5 shrink-0 items-center justify-center rounded-md border-2",
                      checked
                        ? "bg-primary border-primary text-primary-foreground"
                        : "border-input bg-card",
                    )}
                  >
                    {checked && (
                      <CheckIcon className="size-3.5" strokeWidth={3} />
                    )}
                  </span>
                  <span className="text-body-sm flex-1 font-semibold">
                    {o.label}
                  </span>
                  {o.hint && (
                    <span className="text-caption text-foreground-secondary">
                      {o.hint}
                    </span>
                  )}
                </button>
              );
            })}
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-label mb-1 font-bold">Format</legend>
            <div className="grid grid-cols-2 gap-2.5">
              {formats.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={format === f.key}
                  onClick={() => setFormat(f.key)}
                  className={cn(
                    "focus-visible:ring-ring flex flex-col items-start rounded-lg border p-3 text-left outline-none focus-visible:ring-4",
                    format === f.key
                      ? "border-primary bg-muted border-2"
                      : "bg-card",
                  )}
                >
                  <span className="text-body-sm font-bold">{f.label}</span>
                  <span className="text-caption text-foreground-secondary">
                    {f.ext}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
          <div className="flex gap-2.5 max-md:flex-col-reverse">
            <Button
              variant="outline"
              size="lg"
              onClick={close}
              className="flex-1"
            >
              Batal
            </Button>
            <Button
              size="lg"
              disabled={!sections.length}
              onClick={run}
              className="flex-[1.6]"
            >
              Export {sections.length} bagian
            </Button>
          </div>
        </>
      )}

      {step.kind === "preparing" && (
        <>
          <div className="flex flex-col gap-1.5">
            <div className="bg-muted h-1.5 overflow-hidden rounded-full">
              <div className="bg-primary h-full w-full animate-pulse rounded-full" />
            </div>
            <p className="text-label text-foreground-secondary">
              Menyiapkan {step.count} bagian…
            </p>
          </div>
          <Button variant="outline" onClick={close} className="self-start">
            Batalkan
          </Button>
        </>
      )}

      {step.kind === "done" && (
        <>
          <div className="bg-muted flex items-center gap-3 rounded-lg border p-3">
            <span className="bg-card text-caption text-primary flex size-10 shrink-0 items-center justify-center rounded-md border font-extrabold">
              {step.format}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body-sm truncate font-bold">{step.fileName}</p>
              <p className="text-caption text-foreground-secondary">
                {step.count} {step.format === "XLSX" ? "sheet" : "bagian"} ·{" "}
                {fileSize(step.blob.size)}
              </p>
            </div>
          </div>
          <div className="flex gap-2.5 max-md:flex-col-reverse">
            <Button
              variant="outline"
              size="lg"
              onClick={() => saveBlob(step.blob, step.fileName)}
              className="flex-1"
            >
              Unduh lagi
            </Button>
            <Button size="lg" onClick={close} className="flex-1">
              Selesai
            </Button>
          </div>
        </>
      )}
    </ResponsiveSheet>
  );
}
