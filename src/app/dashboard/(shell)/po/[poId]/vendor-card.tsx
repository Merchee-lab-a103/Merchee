"use client";

import { useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  CheckIcon,
  CircleAlertIcon,
  CopyIcon,
  FileIcon,
  UploadIcon,
} from "lucide-react";

import { ImageViewer } from "@/components/image-viewer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import { listPaymentProviders, uploadFile } from "@/lib/api/endpoints";
import type { VendorBankAccount } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { copyText } from "@/lib/copy-text";
import { isImageFile } from "@/lib/files";
import { paymentProofMaxBytes } from "@/lib/payment-proof";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { waLink } from "@/lib/format";
import { cn } from "@/lib/utils";

/*
 * Bagian kartu vendor yang dipakai Kirim & bayar vendor dan Produksi: baris
 * berikon, badge, rekening, dan unggah bukti.
 */

type Vendor = {
  vendorName: string;
  items: { qty: number; productName: string }[];
};

/** Link WhatsApp "Chat vendor", atau null kalau nomornya tidak ada. */
export function chatLink(
  vendor: { vendorName: string; whatsapp: string | null },
  poTitle: string,
) {
  return vendor.whatsapp
    ? waLink(vendor.whatsapp, `Halo ${vendor.vendorName}, saya PIC ${poTitle}.`)
    : null;
}

/** "164 Kaos · 23 Crewneck" */
export const itemsLine = (vendor: Vendor) =>
  vendor.items.map((i) => `${i.qty} ${i.productName}`).join(" · ");

export function Card({ children }: { children: ReactNode }) {
  return (
    <div className="bg-card shadow-card flex min-w-0 flex-col gap-3.5 rounded-xl border p-4.5 md:p-5">
      {children}
    </div>
  );
}

export function CardHeader({ vo, badge }: { vo: Vendor; badge: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-body-lg font-extrabold">{vo.vendorName}</p>
        <p className="text-label text-foreground-secondary">{itemsLine(vo)}</p>
      </div>
      <span className="shrink-0">{badge}</span>
    </div>
  );
}

/**
 * Satu baris "ikon · label · angka". `strong` = nominal yang dibayar sekarang,
 * `danger` = masalah (mis. barang kurang).
 */
export function Line({
  icon: Icon,
  label,
  value,
  strong = false,
  danger = false,
}: {
  icon: typeof CheckIcon;
  label: string;
  value?: string;
  strong?: boolean;
  danger?: boolean;
}) {
  return (
    <div
      className={cn(
        "text-body-sm flex items-center justify-between gap-3",
        danger && "text-destructive",
      )}
    >
      <span
        className={cn(
          "flex min-w-0 items-center gap-2.5",
          strong ? "font-bold" : !danger && "text-foreground-secondary",
        )}
      >
        {/* Yang sudah beres: centang biru tebal, supaya kartu selesai tidak polos. */}
        <Icon
          aria-hidden
          strokeWidth={Icon === CheckIcon ? 3 : undefined}
          className={cn(
            "size-4 shrink-0",
            !danger && (strong || Icon === CheckIcon) && "text-primary",
          )}
        />
        {label}
      </span>
      {value && (
        <span
          className={cn(
            "shrink-0",
            strong
              ? "text-body-lg font-extrabold"
              : !danger && "text-foreground-secondary",
          )}
        >
          {value}
        </span>
      )}
    </div>
  );
}

/** Aksi kedua berupa teks biru berikon, mis. "Chat vendor" atau "Ubah catatan". */
export function ActionLink({
  icon: Icon,
  children,
  href,
  onClick,
}: {
  icon: typeof CheckIcon;
  children: ReactNode;
  href?: string;
  onClick?: () => void;
}) {
  const className =
    "text-primary text-body-sm focus-visible:ring-ring flex w-fit items-center gap-2.5 rounded-sm font-bold outline-none hover:underline focus-visible:ring-4";
  const content = (
    <>
      <Icon aria-hidden className="size-4 shrink-0" />
      {children}
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {content}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
}

/** Progres tahap vendor: satu ruas per tahap, yang sudah tercapai biru. */
export function StageBar({ done, total }: { done: number; total: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Tahap produksi"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      className="flex gap-1.5"
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-1.5 flex-1 rounded-full",
            i < done ? "bg-primary" : "bg-input",
          )}
        />
      ))}
    </div>
  );
}

export const Done = ({ label }: { label: string }) => (
  <Badge variant="info">
    <CheckIcon strokeWidth={3} />
    {label}
  </Badge>
);

/**
 * Kotak peringatan: merah untuk masalah (mis. vendor bilang pembayaran belum
 * masuk), kuning untuk yang boleh diteruskan PIC.
 */
export function Alert({
  title,
  note,
  tone = "danger",
}: {
  title: string;
  note?: string;
  tone?: "danger" | "warning";
}) {
  return (
    <div
      className={cn(
        "text-body-sm flex gap-2.5 rounded-lg p-3.5",
        tone === "danger"
          ? "bg-destructive-tint text-destructive"
          : "bg-warning-tint text-warning",
      )}
    >
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        <p className="font-bold">{title}</p>
        {note && <p className="wrap-break-word">{note}</p>}
      </div>
    </div>
  );
}

export function ProofLink({
  src,
  alt,
  label = "Lihat bukti",
}: {
  src: string;
  alt: string;
  label?: string;
}) {
  return (
    <span className="text-primary flex items-center gap-2">
      <FileIcon aria-hidden className="size-4 shrink-0" />
      <ImageViewer src={src} alt={alt} label={label} className="h-auto p-0" />
    </span>
  );
}

/** Rekening vendor Merchee dari profil portalnya: tampil + salin, tidak diubah PIC. */
export function BankAccountBox({ account }: { account: VendorBankAccount }) {
  const { data: providers } = useApi("payment-providers", listPaymentProviders);
  const provider = providers?.find(
    (p) => p.code === account.providerCode.toUpperCase(),
  );
  return (
    <div className="bg-accent/60 flex items-center gap-3 rounded-lg p-3">
      {/* Logo bank/e-wallet; kode teks kalau penyedianya tidak dikenal. */}
      <span className="bg-card text-caption relative flex h-9 min-w-13 shrink-0 items-center justify-center self-start overflow-hidden rounded-md border px-1.5 font-extrabold">
        {provider ? (
          <Image
            src={provider.logoUrl}
            alt={provider.name}
            fill
            className="object-contain p-1.5"
          />
        ) : (
          account.providerCode || "–"
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body font-extrabold break-all">
          {account.accountNumber}
        </p>
        <p className="text-caption text-foreground-secondary wrap-break-word">
          {account.accountName}
        </p>
      </div>
      <Button
        variant="outline"
        size="icon-xs"
        aria-label="Salin nomor rekening"
        title="Salin"
        className="rounded-full"
        onClick={() =>
          copyText(account.accountNumber, "Nomor rekening disalin")
        }
      >
        <CopyIcon />
      </Button>
    </div>
  );
}

/**
 * Pilih bukti bayar: diunggah dulu, lalu tampil pratinjau (gambar bisa diperbesar)
 * dan bisa diganti sebelum dikirim. Dipakai di Bayar vendor dan pelunasan Produksi.
 */
export function ProofPicker({
  poId,
  proofUrl,
  proofName,
  alt,
  label,
  onUploaded,
  primary = false,
  className,
}: {
  poId: string;
  proofUrl: string | null | undefined;
  proofName?: string | null;
  alt: string;
  label: string;
  onUploaded: (proofUrl: string, proofName: string) => void;
  /** Tombol unggah utama (biru, besar) sebagai aksi kartu, bukan kotak putus-putus. */
  primary?: boolean;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    // Dicek dulu di sini supaya berkas yang pasti ditolak BE tidak sempat dikirim.
    const problem = proofFileProblem(file);
    setError(problem);
    if (problem) return;
    setUploading(true);
    try {
      const f = await uploadFile(file, poId, "VENDOR_PROOF");
      onUploaded(f.fileUrl, f.fileName);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.code === "FILE_TOO_LARGE")
        setError(PROOF_TOO_LARGE);
      else if (e instanceof ApiError && e.code === "INVALID_FILE")
        setError(PROOF_INVALID);
      else toastSaveFailed(() => upload(file));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
      {proofUrl ? (
        <div className="bg-muted flex min-w-0 flex-col gap-2 rounded-lg border p-2">
          {isImageFile(proofName ?? proofUrl) && (
            <span className="bg-card relative block h-40 overflow-hidden rounded-md border">
              <Image
                src={proofUrl}
                alt={alt}
                fill
                unoptimized
                className="object-contain"
              />
              <ImageViewer src={proofUrl} alt={alt} />
            </span>
          )}
          <div className="flex items-center gap-2.5">
            {!isImageFile(proofName ?? proofUrl) && (
              <span className="bg-card text-caption flex size-10 shrink-0 items-center justify-center rounded-md border font-extrabold">
                PDF
              </span>
            )}
            <CheckIcon
              className="text-primary size-4 shrink-0"
              strokeWidth={3}
            />
            <span className="text-body-sm min-w-0 flex-1 truncate font-bold">
              {proofName ?? "Bukti diunggah"}
            </span>
            <Button
              variant="outline"
              size="md"
              disabled={uploading}
              onClick={() => input.current?.click()}
            >
              {uploading ? "Mengunggah…" : "Ganti"}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant={primary ? "default" : "dashed"}
          size={primary ? "lg" : "default"}
          disabled={uploading}
          onClick={() => input.current?.click()}
          className={cn("min-w-0", !primary && "text-primary")}
        >
          {!primary && <UploadIcon />}
          {uploading ? "Mengunggah…" : label}
        </Button>
      )}
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        !proofUrl &&
        !primary && (
          <p className="text-caption text-muted-foreground">
            JPG, PNG, atau PDF, maks. 5 MB.
          </p>
        )
      )}
    </div>
  );
}

export const PROOF_TOO_LARGE = "Berkas terlalu besar. Maksimal 5 MB.";
export const PROOF_INVALID =
  "Format tidak didukung. Gunakan JPG, PNG, atau PDF.";

/** Aturan sama dengan BE: JPG/PNG/PDF, tidak kosong, maks. 5 MB. */
export function proofFileProblem(file: File) {
  const typeOk =
    ["image/jpeg", "image/png", "application/pdf"].includes(file.type) ||
    /\.(jpe?g|png|pdf)$/i.test(file.name);
  if (!typeOk) return PROOF_INVALID;
  if (file.size === 0) return "Berkasnya kosong. Pilih berkas lain.";
  if (file.size > paymentProofMaxBytes) return PROOF_TOO_LARGE;
  return null;
}
