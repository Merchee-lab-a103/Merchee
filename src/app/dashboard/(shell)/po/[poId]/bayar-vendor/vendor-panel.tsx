"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CheckIcon, ChevronDownIcon, UploadIcon } from "lucide-react";

import { ImageViewer } from "@/components/image-viewer";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { listPaymentProviders, uploadFile } from "@/lib/api/endpoints";
import type { VendorBankAccount, VendorOrder } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { copyText } from "@/lib/copy-text";
import { isImageFile } from "@/lib/files";
import { rupiah } from "@/lib/format";
import { paymentProofMaxBytes } from "@/lib/payment-proof";
import { checkAccountName, checkAccountNumber } from "@/lib/po-rules";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { usePo } from "../po-context";

/**
 * Isian PIC sebelum "Kirim bukti" (rekening vendor manual diisi PIC). Disimpan di
 * halaman dan dikirim bersama request bayar.
 */
export type VendorDraft = {
  bankAccount?: VendorBankAccount;
  proofUrl?: string;
  proofName?: string;
};

export function withDraft(vo: VendorOrder, draft?: VendorDraft) {
  return {
    bankAccount: draft?.bankAccount ?? vo.bankAccount,
    // Bukti lama tidak dipakai lagi: kalau vendor bilang belum masuk, unggah baru.
    proofUrl: draft?.proofUrl ?? null,
  };
}

/** Siap dibayar: bukti sudah diunggah, dan rekening terisi (kecuali toko online). */
export function isReady(vo: VendorOrder, draft?: VendorDraft) {
  const { bankAccount, proofUrl } = withDraft(vo, draft);
  return !!proofUrl && (vo.paymentScheme === "ONLINE_STORE" || !!bankAccount);
}

const itemsLine = (vo: VendorOrder) =>
  vo.items.map((i) => `${i.productName} ${i.qty}`).join(" · ");

const proofLabel = (vo: VendorOrder) =>
  vo.paymentScheme === "DP_50" ? "bukti DP" : "bukti bayar";

type PanelProps = {
  vendorOrders: VendorOrder[];
  /** Vendor pertama yang bisa dibayar (bukan toko online); kartunya terbuka di awal. */
  nextId?: string;
  /** PO Selesai: kartu hanya ringkasan, tanpa tombol. */
  readOnly?: boolean;
  drafts: Record<string, VendorDraft>;
  onDraft: (id: string, draft: VendorDraft) => void;
  sendingId: string | null;
  onSend: (vo: VendorOrder) => void;
};

/** Daftar vendor di tahap Bayar vendor: kartu tiap vendor dan toko online. */
export function VendorPanel(props: PanelProps) {
  const { vendorOrders, nextId, readOnly } = props;
  // Kartu yang dipilih PIC (null = semua ditutup). Selama belum memilih, atau
  // pilihannya sudah dibayar, yang terbuka vendor pertama yang bisa dibayar.
  const [chosen, setChosen] = useState<string | null>();
  const [storesOpen, setStoresOpen] = useState(false);
  const vendors = vendorOrders.filter(
    (v) => v.paymentScheme !== "ONLINE_STORE",
  );
  const chosenDone = chosen && !vendors.find((v) => v.id === chosen)?.payable;
  const openId = chosen === undefined || chosenDone ? nextId : chosen;
  const stores = vendorOrders.filter((v) => v.paymentScheme === "ONLINE_STORE");

  return (
    <section className="flex flex-col gap-3.5">
      <h2 className="text-h6">Bayar ke</h2>
      {!vendorOrders.length && (
        <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border p-4">
          Belum ada vendor. Isi vendor dan modal per pcs tiap barang di langkah
          Vendor.
        </p>
      )}
      <div className="flex flex-col gap-3.5 md:grid md:grid-cols-2 md:items-start xl:grid-cols-3">
        {vendors.map((vo) => {
          // Hanya vendor yang sudah menerima dan belum dibayar yang bisa dibuka;
          // satu kartu sekaligus.
          const expandable = vo.payable && !readOnly;
          const expanded = expandable && vo.id === openId;
          return (
            <div
              key={vo.id}
              className={cn(
                "bg-card shadow-card flex flex-col rounded-xl p-4.5",
                expanded ? "border-primary gap-3.5 border-2" : "gap-3 border",
              )}
            >
              {expandable ? (
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setChosen(expanded ? null : vo.id)}
                  className="focus-visible:ring-ring -m-1 rounded-md p-1 text-left outline-none focus-visible:ring-4"
                >
                  <VendorHeader vo={vo} expanded={expanded} />
                </button>
              ) : (
                <VendorHeader vo={vo} />
              )}
              {expanded ? (
                <>
                  <VendorForm vo={vo} {...props} />
                  <SendButton vo={vo} {...props} />
                </>
              ) : expandable ? (
                <>
                  <PayLine vo={vo} />
                  <Button variant="outline" onClick={() => setChosen(vo.id)}>
                    Buka detail &amp; bayar
                  </Button>
                </>
              ) : (
                <WaitingNote vo={vo} readOnly={readOnly} />
              )}
            </div>
          );
        })}
        {stores.length > 0 && (
          <div className="bg-card shadow-card flex flex-col gap-3 rounded-xl border p-4.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-body-lg font-extrabold">
                  Toko online · {stores.length} toko
                </p>
                <p className="text-label text-foreground-secondary">
                  {stores.map(itemsLine).join(" · ")}
                </p>
              </div>
              {stores.every((s) => s.sendStatus === "SENT") ? (
                <Badge variant="info">Dicatat</Badge>
              ) : (
                <Badge variant="outline">Belum dicatat</Badge>
              )}
            </div>
            {!props.readOnly && (
              <Button variant="outline" onClick={() => setStoresOpen(true)}>
                Catat pembelian
              </Button>
            )}
          </div>
        )}
      </div>

      <ResponsiveSheet
        open={storesOpen}
        onOpenChange={setStoresOpen}
        title="Catat pembelian"
        description="Unggah struk atau bukti bayar tiap toko, lalu catat."
      >
        <ul className="flex flex-col divide-y">
          {stores.map((vo) => (
            <li key={vo.id} className="flex flex-col gap-2.5 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-body font-extrabold">{vo.vendorName}</p>
                  <p className="text-label text-foreground-secondary">
                    {itemsLine(vo)}
                  </p>
                </div>
                <span className="text-body shrink-0 font-extrabold">
                  {rupiah(vo.totalCost)}
                </span>
              </div>
              {vo.sendStatus === "SENT" ? (
                <Badge variant="info" className="self-start">
                  <CheckIcon strokeWidth={3} />
                  Dicatat
                </Badge>
              ) : (
                <div className="flex items-start gap-2">
                  <ProofUpload
                    vo={vo}
                    draft={props.drafts[vo.id]}
                    onDraft={props.onDraft}
                    label="Upload struk"
                    className="flex-1"
                  />
                  <Button
                    disabled={
                      !isReady(vo, props.drafts[vo.id]) ||
                      props.sendingId === vo.id
                    }
                    onClick={() => props.onSend(vo)}
                  >
                    Catat
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </ResponsiveSheet>
    </section>
  );
}

/** Kenapa kartu belum bisa dibayar: belum dikirim, menunggu vendor, atau ditolak. */
function WaitingNote({
  vo,
  readOnly,
}: {
  vo: VendorOrder;
  readOnly?: boolean;
}) {
  const { po } = usePo();
  const rekap = !readOnly && (
    <Link
      href={`/dashboard/po/${po.id}/rekap`}
      className="text-primary font-bold hover:underline"
    >
      Buka rekap
    </Link>
  );
  if (vo.vendorStatus === "NOT_SENT")
    return (
      <p className="text-caption text-foreground-secondary">
        Kirim pesanannya dulu dari halaman Rekap. {rekap}
      </p>
    );
  if (vo.vendorStatus === "WAITING")
    return (
      <p className="text-caption text-foreground-secondary">
        Form bayar terbuka setelah {vo.vendorName} menerima pesanan.
      </p>
    );
  if (vo.vendorStatus === "REJECTED")
    return (
      <p className="text-caption text-destructive">
        {vo.vendorName} menolak pesanan
        {vo.progress?.rejectReason && `: ${vo.progress.rejectReason}`}. Cari
        vendor lain dari halaman Rekap. {rekap}
      </p>
    );
  return <PayLine vo={vo} />;
}

/** Tombol kirim di bawah form tiap vendor; aktif setelah rekening dan bukti lengkap. */
function SendButton({
  vo,
  drafts,
  sendingId,
  onSend,
}: { vo: VendorOrder } & PanelProps) {
  const ready = isReady(vo, drafts[vo.id]);
  return (
    <Button
      size="lg"
      disabled={!ready || !!sendingId}
      title={
        ready ? undefined : `Isi rekening dan upload ${proofLabel(vo)} dulu`
      }
      onClick={() => onSend(vo)}
    >
      {sendingId === vo.id ? "Mengirim…" : `Kirim ${proofLabel(vo)}`}
    </Button>
  );
}

/** `expanded` diisi untuk kartu yang bisa dibuka-tutup (ada panah). */
function VendorHeader({
  vo,
  expanded,
}: {
  vo: VendorOrder;
  expanded?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-body-lg font-extrabold">{vo.vendorName}</p>
        <p className="text-label text-foreground-secondary">
          {vo.vendorSource && `${vo.vendorSource} · `}
          {itemsLine(vo)}
        </p>
      </div>
      <span className="flex shrink-0 items-center gap-1.5">
        <StatusBadge vo={vo} />
        {expanded !== undefined && (
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "text-foreground-secondary size-4 transition-transform",
              expanded && "rotate-180",
            )}
          />
        )}
      </span>
    </div>
  );
}

function StatusBadge({ vo }: { vo: VendorOrder }) {
  if (vo.vendorStatus === "NOT_SENT")
    return <Badge variant="outline">Belum dikirim</Badge>;
  if (vo.vendorStatus === "WAITING")
    return <Badge variant="warning">Menunggu vendor</Badge>;
  if (vo.vendorStatus === "REJECTED")
    return <Badge variant="destructive">Ditolak</Badge>;
  if (vo.progress?.dp.status === "NOT_RECEIVED")
    return <Badge variant="destructive">Belum masuk</Badge>;
  if (vo.paymentStatus === "UNPAID")
    return <Badge variant="warning">Belum dibayar</Badge>;
  return (
    <Badge variant="info">
      <CheckIcon strokeWidth={3} />
      Dibayar
    </Badge>
  );
}

/** Baris ringkas di kartu kecil: "164 × Rp8.000 · bayar penuh   Rp1.312.000". */
function PayLine({ vo }: { vo: VendorOrder }) {
  const [only] = vo.items;
  return (
    <div className="text-body-sm flex items-center justify-between gap-3">
      <span className="text-foreground-secondary">
        {vo.items.length === 1
          ? `${only.qty} × ${rupiah(only.costPerPiece)}`
          : `${vo.items.length} barang`}
        {vo.paymentScheme === "DP_50"
          ? ` · DP ${vo.dpPercent}%`
          : " · bayar penuh"}
      </span>
      <span className="text-body font-extrabold">
        {rupiah(vo.payNowAmount)}
      </span>
    </div>
  );
}

/** Rincian biaya, rekening vendor, dan upload bukti. */
function VendorForm({ vo, drafts, onDraft }: { vo: VendorOrder } & PanelProps) {
  const draft = drafts[vo.id];
  const dp = vo.progress?.dp;
  return (
    <>
      {dp?.status === "NOT_RECEIVED" && (
        <div className="bg-destructive-tint text-destructive text-body-sm flex flex-col gap-1 rounded-lg p-3.5">
          <p className="font-bold">
            {vo.vendorName} bilang pembayarannya belum masuk.
          </p>
          {dp.note && (
            <p className="wrap-break-word">Alasan vendor: {dp.note}</p>
          )}
          <p>Cek lagi transfernya, lalu unggah bukti terbaru.</p>
        </div>
      )}
      <dl className="text-body-sm flex flex-col gap-1.5 border-b pb-3">
        {vo.items.map((i) => (
          <div key={i.productName} className="flex justify-between gap-3">
            <dt className="text-foreground-secondary">
              {i.qty} × {rupiah(i.costPerPiece)}
            </dt>
            <dd className="font-bold">{rupiah(i.subtotal)}</dd>
          </div>
        ))}
      </dl>
      <div className="flex items-end justify-between gap-3">
        <span className="text-body-sm font-semibold">Total</span>
        <span className="text-h5 md:text-h4">{rupiah(vo.totalCost)}</span>
      </div>
      <div className="text-body-sm text-primary flex items-center justify-between gap-3 font-bold">
        <span>
          {vo.paymentScheme === "DP_50"
            ? `DP ${vo.dpPercent}% (bayar sekarang)`
            : "Bayar penuh · bayar sekarang"}
        </span>
        <span className="text-h6">{rupiah(vo.payNowAmount)}</span>
      </div>
      <BankAccountBox vo={vo} draft={draft} onDraft={onDraft} />
      <ProofUpload
        vo={vo}
        draft={draft}
        onDraft={onDraft}
        label={`Upload ${proofLabel(vo)}`}
      />
    </>
  );
}

/** Rekening vendor: tampil + Salin, atau isian manual (Sprint 1). */
function BankAccountBox({
  vo,
  draft,
  onDraft,
}: {
  vo: VendorOrder;
  draft?: VendorDraft;
  onDraft: PanelProps["onDraft"];
}) {
  const account = withDraft(vo, draft).bankAccount;
  const [editing, setEditing] = useState(!account);
  const { data: providers } = useApi("payment-providers", listPaymentProviders);
  const [form, setForm] = useState<VendorBankAccount>(
    account ?? { providerCode: "", accountNumber: "", accountName: "" },
  );
  const [checked, setChecked] = useState(false);

  if (account && !editing)
    return (
      <div className="bg-muted flex items-center gap-3 rounded-lg border p-3">
        <span className="bg-card text-caption flex h-10 min-w-10 shrink-0 items-center justify-center self-start rounded-md border px-1.5 font-extrabold">
          {account.providerCode || "–"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-caption text-foreground-secondary">
            Rekening vendor
          </p>
          <p className="text-body font-extrabold break-all">
            {account.accountNumber}
          </p>
          <p className="text-caption text-foreground-secondary wrap-break-word">
            a.n. {account.accountName}
          </p>
          {/* Rekening vendor Merchee diisi vendor sendiri di portalnya, jadi tidak diubah PIC. */}
          {!vo.vendorAccount && (
            <button
              type="button"
              className="text-caption text-primary font-bold hover:underline"
              onClick={() => setEditing(true)}
            >
              Ubah
            </button>
          )}
        </div>
        <Button
          variant="outline"
          size="md"
          onClick={() =>
            copyText(account.accountNumber, "Nomor rekening disalin")
          }
        >
          Salin
        </Button>
      </div>
    );

  const type = providers?.find((p) => p.code === form.providerCode)?.type;
  const numberError = form.accountNumber.trim()
    ? checkAccountNumber(type, form.accountNumber)
    : "Nomor rekening wajib diisi.";
  const nameError = form.accountName.trim()
    ? checkAccountName(form.accountName)
    : "Atas nama wajib diisi.";
  const providerError = form.providerCode ? null : "Pilih bank atau e-wallet.";

  function save() {
    setChecked(true);
    if (providerError || numberError || nameError) return;
    onDraft(vo.id, {
      bankAccount: {
        providerCode: form.providerCode,
        accountNumber: form.accountNumber.trim(),
        accountName: form.accountName.trim(),
      },
    });
    setEditing(false);
  }

  const id = `vendor-${vo.id}`;
  return (
    <div className="bg-muted flex flex-col gap-2.5 rounded-lg border p-3">
      <p className="text-body-sm font-bold">Rekening vendor</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-provider`}>Bank / e-wallet</Label>
        <select
          id={`${id}-provider`}
          value={form.providerCode}
          onChange={(e) => setForm({ ...form, providerCode: e.target.value })}
          className="border-input bg-card text-body h-11 rounded-md border px-3 font-semibold"
        >
          <option value="">Pilih</option>
          {providers
            ?.filter((p) => p.type !== "QRIS")
            .map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
        </select>
        {checked && providerError && <FieldError>{providerError}</FieldError>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-number`}>Nomor rekening</Label>
        <Input
          id={`${id}-number`}
          inputMode="numeric"
          value={form.accountNumber}
          aria-invalid={(checked && !!numberError) || undefined}
          onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
          className="h-11"
        />
        {checked && numberError && <FieldError>{numberError}</FieldError>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`}>Atas nama</Label>
        <Input
          id={`${id}-name`}
          value={form.accountName}
          aria-invalid={(checked && !!nameError) || undefined}
          onChange={(e) => setForm({ ...form, accountName: e.target.value })}
          className="h-11"
        />
        {checked && nameError && <FieldError>{nameError}</FieldError>}
      </div>
      <div className="flex justify-end gap-2">
        {account && (
          <Button variant="ghost" size="md" onClick={() => setEditing(false)}>
            Batal
          </Button>
        )}
        <Button size="md" onClick={save}>
          Simpan rekening
        </Button>
      </div>
    </div>
  );
}

function ProofUpload({
  vo,
  draft,
  onDraft,
  label,
  className,
}: {
  vo: VendorOrder;
  draft?: VendorDraft;
  onDraft: PanelProps["onDraft"];
  label: string;
  className?: string;
}) {
  const { po } = usePo();
  return (
    <ProofPicker
      poId={po.id}
      proofUrl={withDraft(vo, draft).proofUrl}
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
  className,
}: {
  poId: string;
  proofUrl: string | null | undefined;
  proofName?: string | null;
  alt: string;
  label: string;
  onUploaded: (proofUrl: string, proofName: string) => void;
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
          variant="dashed"
          disabled={uploading}
          onClick={() => input.current?.click()}
          className="text-primary min-w-0"
        >
          <UploadIcon />
          {uploading ? "Mengunggah…" : label}
        </Button>
      )}
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        !proofUrl && (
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
