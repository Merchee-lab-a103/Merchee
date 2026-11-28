"use client";

import { useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { CheckIcon, UploadIcon } from "lucide-react";

import { ImageViewer } from "@/components/image-viewer";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { listPaymentProviders, uploadFile } from "@/lib/api/endpoints";
import type { VendorBankAccount, VendorOrder } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { copyText } from "@/lib/copy-text";
import { rupiah } from "@/lib/format";
import { checkAccountName, checkAccountNumber } from "@/lib/po-rules";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";

/**
 * Isian PIC sebelum "Kirim" (Sprint 1: rekening diisi manual). Disimpan di halaman
 * dan dikirim bersama request `send`.
 */
export type VendorDraft = {
  bankAccount?: VendorBankAccount;
  proofUrl?: string;
  proofName?: string;
};

export function withDraft(vo: VendorOrder, draft?: VendorDraft) {
  return {
    bankAccount: draft?.bankAccount ?? vo.bankAccount,
    proofUrl: draft?.proofUrl ?? vo.proofUrl,
  };
}

/** Siap dikirim: bukti sudah diunggah, dan rekening terisi (kecuali toko online). */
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
  /** Vendor pertama yang belum dikirim (bukan toko online); kartunya dibuka penuh. */
  nextId?: string;
  drafts: Record<string, VendorDraft>;
  onDraft: (id: string, draft: VendorDraft) => void;
  sendingId: string | null;
  onSend: (vo: VendorOrder) => void;
};

/** Panel "Kirim ke" (hi-fi 30). */
export function VendorPanel(props: PanelProps) {
  const { vendorOrders, nextId } = props;
  const [detail, setDetail] = useState<VendorOrder | null>(null);
  const [storesOpen, setStoresOpen] = useState(false);
  const vendors = vendorOrders.filter(
    (v) => v.paymentScheme !== "ONLINE_STORE",
  );
  const stores = vendorOrders.filter((v) => v.paymentScheme === "ONLINE_STORE");

  return (
    <section className="flex flex-col gap-3.5">
      <h2 className="text-h6">Kirim ke</h2>
      {!vendorOrders.length && (
        <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border p-4">
          Belum ada vendor. Isi vendor dan modal per pcs tiap barang di langkah
          Vendor.
        </p>
      )}
      {vendors.map((vo) =>
        vo.id === nextId ? (
          <div
            key={vo.id}
            className="bg-card border-primary shadow-card flex flex-col gap-3.5 rounded-xl border-2 p-4.5"
          >
            <VendorHeader vo={vo} />
            <VendorForm vo={vo} {...props} />
          </div>
        ) : (
          <div
            key={vo.id}
            className="bg-card shadow-card flex flex-col gap-3 rounded-xl border p-4.5"
          >
            <VendorHeader vo={vo} withSource />
            {vo.sendStatus === "NOT_SENT" && (
              <>
                <PayLine vo={vo} />
                <Button variant="outline" onClick={() => setDetail(vo)}>
                  Buka detail &amp; kirim
                </Button>
              </>
            )}
          </div>
        ),
      )}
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
          <Button variant="outline" onClick={() => setStoresOpen(true)}>
            Catat pembelian
          </Button>
        </div>
      )}

      <Sheet
        open={!!detail}
        onOpenChange={(open) => !open && setDetail(null)}
        title={detail?.vendorName ?? ""}
        description={detail ? itemsLine(detail) : undefined}
      >
        {detail && (
          <>
            <VendorForm vo={detail} {...props} />
            <Button
              size="lg"
              disabled={
                !isReady(detail, props.drafts[detail.id]) ||
                props.sendingId === detail.id
              }
              onClick={() => {
                props.onSend(detail);
                setDetail(null);
              }}
            >
              Kirim pesanan ke {detail.vendorName}
            </Button>
          </>
        )}
      </Sheet>

      <Sheet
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
                <div className="flex gap-2">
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
      </Sheet>
    </section>
  );
}

function VendorHeader({
  vo,
  withSource = false,
}: {
  vo: VendorOrder;
  withSource?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-body-lg font-extrabold">{vo.vendorName}</p>
        <p className="text-label text-foreground-secondary">
          {withSource && vo.vendorSource && `${vo.vendorSource} · `}
          {itemsLine(vo)}
        </p>
      </div>
      {vo.sendStatus === "SENT" ? (
        <Badge variant="info">
          <CheckIcon strokeWidth={3} />
          Terkirim
        </Badge>
      ) : (
        <Badge variant="warning">Belum dikirim</Badge>
      )}
    </div>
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
        {vo.paymentScheme === "DP_50" ? " · DP 50%" : " · bayar penuh"}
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
  return (
    <>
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
            ? "DP 50% · bayar sekarang"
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
        <span className="bg-card text-caption flex size-10 shrink-0 items-center justify-center rounded-md border font-extrabold">
          {account.providerCode || "–"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-caption text-foreground-secondary truncate">
            Rekening vendor · a.n. {account.accountName}
          </p>
          <p className="text-body font-extrabold">{account.accountNumber}</p>
          <button
            type="button"
            className="text-caption text-primary font-bold hover:underline"
            onClick={() => setEditing(true)}
          >
            Ubah
          </button>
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
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const proofUrl = withDraft(vo, draft).proofUrl;
  const alt = `Bukti bayar ${vo.vendorName}`;

  async function upload(file: File) {
    setUploading(true);
    try {
      const f = await uploadFile(file);
      onDraft(vo.id, { proofUrl: f.fileUrl, proofName: f.fileName });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(() => upload(file));
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
      {proofUrl ? (
        <div
          className={cn(
            "bg-muted flex min-w-0 flex-col gap-2 rounded-lg border p-2",
            className,
          )}
        >
          {isImage(draft?.proofName ?? proofUrl) && (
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
            {!isImage(draft?.proofName ?? proofUrl) && (
              <span className="bg-card text-caption flex size-10 shrink-0 items-center justify-center rounded-md border font-extrabold">
                PDF
              </span>
            )}
            <CheckIcon
              className="text-primary size-4 shrink-0"
              strokeWidth={3}
            />
            <span className="text-body-sm min-w-0 flex-1 truncate font-bold">
              {draft?.proofName ?? "Bukti diunggah"}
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
          className={cn("text-primary min-w-0", className)}
        >
          <UploadIcon />
          {uploading ? "Mengunggah…" : label}
        </Button>
      )}
    </>
  );
}

/** Bukti bisa gambar atau PDF; ditebak dari nama file / URL. */
const isImage = (name: string) => /\.(jpe?g|png|webp|gif|heic)$/i.test(name);

/** Pop-up di desktop, bottom sheet di HP. */
function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const desktop = useIsDesktop();
  if (desktop)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] gap-3.5 overflow-y-auto sm:max-w-115">
          <div className="flex flex-col gap-1">
            <DialogTitle className="text-h5">{title}</DialogTitle>
            {description && (
              <DialogDescription>{description}</DialogDescription>
            )}
          </div>
          {children}
        </DialogContent>
      </Dialog>
    );
  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent>
        <div className="flex max-h-[85dvh] flex-col gap-3.5 overflow-y-auto px-4.5 pt-2 pb-6">
          <div className="flex flex-col gap-1">
            <DrawerTitle className="text-h5">{title}</DrawerTitle>
            {description && (
              <DrawerDescription>{description}</DrawerDescription>
            )}
          </div>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
