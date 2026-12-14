"use client";

import { useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  CheckIcon,
  CircleAlertIcon,
  ClockIcon,
  CopyIcon,
  CreditCardIcon,
  FileIcon,
  UploadIcon,
} from "lucide-react";

import { ImageViewer } from "@/components/image-viewer";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import { listPaymentProviders, uploadFile } from "@/lib/api/endpoints";
import type { VendorBankAccount, VendorOrder } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { copyText } from "@/lib/copy-text";
import { isImageFile } from "@/lib/files";
import { rupiah, shortDate } from "@/lib/format";
import { paymentProofMaxBytes } from "@/lib/payment-proof";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { usePo } from "../po-context";

/** Bukti yang dipilih PIC sebelum dikirim; disimpan di halaman. */
export type VendorDraft = {
  proofUrl?: string;
  proofName?: string;
};

const itemsLine = (vo: VendorOrder) =>
  vo.items.map((i) => `${i.qty} ${i.productName}`).join(" · ");

/** Vendor Merchee: pesanan dan bukti DP masuk ke portal vendor. */
const isMerchee = (vo: VendorOrder) =>
  vo.vendorAccount && vo.paymentScheme !== "ONLINE_STORE";

/**
 * Dari sisi PIC sudah beres: terkirim dan dibayar. Sama dengan aturan BE yang
 * membuka Produksi.
 */
export const isSettled = (vo: VendorOrder) =>
  vo.sendStatus === "SENT" && vo.paymentStatus !== "UNPAID";

/** Masih ada yang harus dikerjakan PIC di kartu ini. */
const needsAction = (vo: VendorOrder) =>
  vo.paymentScheme === "ONLINE_STORE" ? vo.sendStatus !== "SENT" : vo.payable;

type PanelProps = {
  vendorOrders: VendorOrder[];
  /** PO Selesai: kartu hanya ringkasan, tanpa tombol. */
  readOnly?: boolean;
  drafts: Record<string, VendorDraft>;
  onDraft: (id: string, draft: VendorDraft) => void;
  sendingId: string | null;
  onSend: (vo: VendorOrder) => void;
};

/**
 * Kartu tiap vendor di tahap Kirim & bayar vendor, dibagi Vendor Merchee dan
 * Non-Merchee. Yang masih butuh aksi di atas, yang sudah selesai di bawah.
 */
export function VendorPanel(props: PanelProps) {
  const { po } = usePo();
  const { vendorOrders, readOnly } = props;
  // sort bawaan stabil: urutan nama di tiap kelompok tetap.
  const sorted = [...vendorOrders].sort(
    (a, b) => Number(needsAction(b)) - Number(needsAction(a)),
  );
  const sections = [
    { title: "Vendor Merchee", list: sorted.filter(isMerchee) },
    { title: "Non-Merchee", list: sorted.filter((vo) => !isMerchee(vo)) },
  ].filter((section) => section.list.length);

  if (!vendorOrders.length)
    return (
      <section className="bg-card shadow-card flex flex-col gap-3.5 rounded-xl border p-4.5 md:max-w-sm">
        <p className="text-body-sm">Belum ada vendor untuk barang di PO ini.</p>
        {!readOnly && (
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href={`/dashboard/po/${po.id}/vendor`} />}
          >
            Isi vendor
          </Button>
        )}
      </section>
    );
  return (
    <div className="flex flex-col gap-5 md:gap-7">
      {sections.map(({ title, list }) => (
        <section key={title} className="flex flex-col gap-3">
          <h2 className="text-h6">{title}</h2>
          <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:items-start xl:grid-cols-3">
            {list.map((vo) =>
              isMerchee(vo) ? (
                <MercheeCard key={vo.id} vo={vo} {...props} />
              ) : (
                <OtherCard key={vo.id} vo={vo} {...props} />
              ),
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="bg-card shadow-card flex min-w-0 flex-col gap-3.5 rounded-xl border p-4.5 md:p-5">
      {children}
    </div>
  );
}

function CardHeader({ vo, badge }: { vo: VendorOrder; badge: ReactNode }) {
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

/** Satu baris "ikon · label · nominal"; `strong` = nominal yang dibayar sekarang. */
function Line({
  icon: Icon,
  label,
  value,
  strong = false,
}: {
  icon: typeof ClockIcon;
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="text-body-sm flex items-center justify-between gap-3">
      <span
        className={cn(
          "flex min-w-0 items-center gap-2.5",
          strong ? "font-bold" : "text-foreground-secondary",
        )}
      >
        {/* Yang sudah dibayar: centang biru tebal, supaya kartu selesai tidak polos. */}
        <Icon
          aria-hidden
          strokeWidth={Icon === CheckIcon ? 3 : undefined}
          className={cn(
            "size-4 shrink-0",
            (strong || Icon === CheckIcon) && "text-primary",
          )}
        />
        {label}
      </span>
      <span
        className={cn(
          "shrink-0",
          strong ? "text-body-lg font-extrabold" : "text-foreground-secondary",
        )}
      >
        {value}
      </span>
    </div>
  );
}

const Done = ({ label }: { label: string }) => (
  <Badge variant="info">
    <CheckIcon strokeWidth={3} />
    {label}
  </Badge>
);

/** Status kartu vendor Merchee (R4-3), dari pesanan dan konfirmasi vendor. */
function mercheeStatus(vo: VendorOrder) {
  if (vo.sendStatus !== "SENT") return "PAY" as const;
  const dp = vo.progress?.dp.status;
  if (dp === "NOT_RECEIVED") return "NOT_RECEIVED" as const;
  if (dp !== "CONFIRMED" && vo.paymentStatus !== "PAID")
    return "PENDING" as const;
  return vo.paymentStatus === "PAID" ? ("PAID" as const) : ("DP" as const);
}

/**
 * Vendor Merchee: bukti DP (atau bayar penuh) terkirim bersama pesanannya, lalu
 * vendor mengonfirmasi buktinya di portal. Rekening dari profil vendor.
 */
function MercheeCard({
  vo,
  readOnly,
  drafts,
  onDraft,
  sendingId,
  onSend,
}: { vo: VendorOrder } & PanelProps) {
  const status = mercheeStatus(vo);
  const full = vo.dpPercent >= 100;
  const payLabel = full ? "Bayar penuh" : `DP ${vo.dpPercent}%`;
  const rest = vo.totalCost - vo.payNowAmount;
  const dp = vo.progress?.dp;
  const draft = drafts[vo.id];
  const proof = full ? "bukti bayar" : "bukti DP";
  const payable = status === "PAY" || status === "NOT_RECEIVED";
  const badge = {
    PAY: <Badge>{payLabel}</Badge>,
    NOT_RECEIVED: <Badge variant="destructive">Belum masuk</Badge>,
    PENDING: <Badge variant="warning">Menunggu konfirmasi</Badge>,
    DP: <Done label="DP dibayar" />,
    PAID: <Done label="Lunas" />,
  }[status];
  return (
    <Card>
      <CardHeader vo={vo} badge={badge} />
      {status === "NOT_RECEIVED" && (
        <div className="bg-destructive-tint text-destructive text-body-sm flex gap-2.5 rounded-lg p-3.5">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0">
            <p className="font-bold">
              Vendor bilang {full ? "pembayaran" : "DP"} belum masuk
            </p>
            {dp?.note && <p className="wrap-break-word">{dp.note}</p>}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2.5">
        {payable ? (
          <Line
            icon={CreditCardIcon}
            label={payLabel}
            value={rupiah(vo.payNowAmount)}
            strong
          />
        ) : (
          <Line
            icon={status === "PENDING" ? ClockIcon : CheckIcon}
            label={status === "PENDING" ? `${payLabel} dikirim` : payLabel}
            value={rupiah(vo.payNowAmount)}
          />
        )}
        {!full && (
          <Line
            icon={status === "PAID" ? CheckIcon : ClockIcon}
            label="Pelunasan"
            value={rupiah(rest)}
          />
        )}
      </div>
      {payable && !readOnly ? (
        <>
          {vo.bankAccount ? (
            <BankAccountBox account={vo.bankAccount} />
          ) : (
            <p className="text-caption text-warning">
              {vo.vendorName} belum mengisi rekening di akun vendornya.
            </p>
          )}
          <ProofUpload
            vo={vo}
            draft={draft}
            onDraft={onDraft}
            label={`Upload ${status === "NOT_RECEIVED" ? "ulang " : ""}${proof}`}
            primary
          />
          {draft?.proofUrl && (
            <Button
              size="lg"
              disabled={!vo.bankAccount || !!sendingId}
              onClick={() => onSend(vo)}
            >
              {sendingId === vo.id ? "Mengirim…" : `Kirim ${proof}`}
            </Button>
          )}
        </>
      ) : (
        vo.proofUrl && (
          <ProofLink src={vo.proofUrl} alt={`Bukti bayar ${vo.vendorName}`} />
        )
      )}
    </Card>
  );
}

/**
 * Non-Merchee: toko online (struk) dan vendor tanpa akun Merchee dari data lama
 * (bukti bayar). Dibayar di luar Merchee, jadi tanpa rekening; langsung dicatat.
 */
function OtherCard({
  vo,
  readOnly,
  drafts,
  onDraft,
  sendingId,
  onSend,
}: { vo: VendorOrder } & PanelProps) {
  const draft = drafts[vo.id];
  const store = vo.paymentScheme === "ONLINE_STORE";
  const dp = !store && vo.dpPercent < 100;
  const proof = store ? "struk" : "bukti bayar";
  if (!needsAction(vo))
    return (
      <Card>
        <CardHeader vo={vo} badge={<Done label="Dicatat" />} />
        <Line
          icon={CheckIcon}
          label={`${dp ? `DP ${vo.dpPercent}% · ` : ""}${rupiah(vo.payNowAmount)}`}
          value={vo.sentAt ? shortDate(vo.sentAt) : ""}
        />
        {vo.proofUrl && (
          <ProofLink
            src={vo.proofUrl}
            alt={`${store ? "Struk" : "Bukti bayar"} ${vo.vendorName}`}
            label={`Lihat ${proof}`}
          />
        )}
      </Card>
    );
  return (
    <Card>
      <CardHeader
        vo={vo}
        badge={<Badge variant="outline">Belum dicatat</Badge>}
      />
      <div className="flex flex-col gap-2.5">
        <Line
          icon={CreditCardIcon}
          label={dp ? `DP ${vo.dpPercent}%` : "Total"}
          value={rupiah(vo.payNowAmount)}
          strong
        />
        {dp && (
          <Line
            icon={ClockIcon}
            label="Pelunasan"
            value={rupiah(vo.totalCost - vo.payNowAmount)}
          />
        )}
      </div>
      {!readOnly && (
        <>
          <ProofUpload
            vo={vo}
            draft={draft}
            onDraft={onDraft}
            label={`Upload ${proof}`}
            primary
          />
          {draft?.proofUrl && (
            <Button size="lg" disabled={!!sendingId} onClick={() => onSend(vo)}>
              {sendingId === vo.id
                ? "Mengirim…"
                : store
                  ? "Catat pembelian"
                  : "Catat pembayaran"}
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

function ProofLink({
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
function BankAccountBox({ account }: { account: VendorBankAccount }) {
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

function ProofUpload({
  vo,
  draft,
  onDraft,
  label,
  primary,
  className,
}: {
  vo: VendorOrder;
  draft?: VendorDraft;
  onDraft: PanelProps["onDraft"];
  label: string;
  primary?: boolean;
  className?: string;
}) {
  const { po } = usePo();
  return (
    <ProofPicker
      primary={primary}
      poId={po.id}
      proofUrl={draft?.proofUrl}
      proofName={draft?.proofName}
      alt={`Bukti bayar ${vo.vendorName}`}
      label={label}
      onUploaded={(proofUrl, proofName) =>
        onDraft(vo.id, { proofUrl, proofName })
      }
      className={className}
    />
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
