"use client";

import { useState } from "react";
import Image from "next/image";
import { Trash2Icon } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ImageViewer } from "@/components/image-viewer";
import { LoadError } from "@/components/load-failed";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import {
  createPaymentMethod,
  deletePaymentMethod,
  listPaymentMethods,
  listPaymentProviders,
  updatePaymentMethod,
} from "@/lib/api/endpoints";
import type {
  PaymentMethod,
  PaymentProvider,
  PaymentProviderCode,
} from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { imageLinkSrc } from "@/lib/format";
import {
  checkAccountName,
  checkAccountNumber,
  checkQrUrl,
} from "@/lib/po-rules";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { usePo } from "../../po-context";

/** Form yang sedang terbuka: edit metode lama, atau tambah metode baru. */
type Editing = { method?: PaymentMethod; code: PaymentProviderCode } | null;

/** `readOnly`: setelah PO dibuka, metode hanya ditampilkan tanpa Edit dan Tambah. */
export function PaymentCard({ readOnly = false }: { readOnly?: boolean }) {
  const { po, reload: reloadPo } = usePo();
  const methods = useApi(`payment-methods:${po.id}`, () =>
    listPaymentMethods(po.id),
  );
  const providers = useApi("payment-providers", listPaymentProviders);
  const [editing, setEditing] = useState<Editing>(null);

  const error = methods.error ?? providers.error;
  const body = error ? (
    <LoadError error={error} title="PO gagal dimuat" onRetry={methods.reload} />
  ) : !methods.data || !providers.data ? (
    <Skeleton className="h-19 rounded-lg" />
  ) : (
    <Methods
      methods={methods.data}
      providers={providers.data}
      readOnly={readOnly}
      editing={editing}
      setEditing={setEditing}
      onSaved={() => {
        setEditing(null);
        methods.reload();
        reloadPo();
      }}
    />
  );

  return (
    <Card className="gap-3.5 p-4 md:gap-4 md:p-5.75">
      <h2 className="text-h5 md:text-h4">Metode pembayaran</h2>
      {body}
    </Card>
  );
}

function providerLabel(p: PaymentProvider | undefined) {
  if (!p) return "";
  return p.type === "BANK" ? `Bank ${p.name}` : p.name;
}

function Methods({
  methods,
  providers,
  readOnly,
  editing,
  setEditing,
  onSaved,
}: {
  methods: PaymentMethod[];
  providers: PaymentProvider[];
  readOnly: boolean;
  editing: Editing;
  setEditing: (e: Editing) => void;
  onSaved: () => void;
}) {
  const used = new Set(methods.map((m) => m.providerCode));
  const available = providers.filter((p) => !used.has(p.code));
  const byCode = (code: PaymentProviderCode) =>
    providers.find((p) => p.code === code);

  if (readOnly && !methods.length)
    return (
      <p className="text-body-sm text-muted-foreground">
        Belum ada metode pembayaran.
      </p>
    );
  return (
    <>
      {methods.map((m) =>
        editing?.method?.id === m.id ? (
          <MethodForm
            key={m.id}
            editing={editing}
            provider={byCode(m.providerCode)}
            onCancel={() => setEditing(null)}
            onSaved={onSaved}
          />
        ) : (
          <MethodCard
            key={m.id}
            method={m}
            provider={byCode(m.providerCode)}
            onEdit={
              readOnly
                ? undefined
                : () => setEditing({ method: m, code: m.providerCode })
            }
          />
        ),
      )}

      {editing && !editing.method && (
        <MethodForm
          editing={editing}
          provider={byCode(editing.code)}
          onCancel={() => setEditing(null)}
          onSaved={onSaved}
        />
      )}

      {!readOnly && available.length > 0 && (
        <div className="flex flex-col gap-2.5 border-t pt-3.5">
          <span className="text-label text-foreground-secondary font-semibold">
            Tambah metode
          </span>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {available.map((p) => (
              <Button
                key={p.code}
                variant="outline"
                size="md"
                onClick={() => setEditing({ code: p.code })}
              >
                <span className="md:hidden">+</span>
                {p.name}
              </Button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Kartu metode tersimpan. Data lama yang formatnya salah ditandai merah. */
function MethodCard({
  method,
  provider,
  onEdit,
}: {
  method: PaymentMethod;
  provider: PaymentProvider | undefined;
  /** Kosong = hanya dilihat. */
  onEdit?: () => void;
}) {
  const errors = [
    checkAccountNumber(provider?.type, method.accountNumber),
    checkAccountName(method.accountName),
    provider?.type === "QRIS" ? checkQrUrl(method.qrUrl ?? "") : null,
  ].filter(Boolean);
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-lg border p-3.25",
        errors.length && "border-destructive",
      )}
    >
      <div className="flex items-center gap-3">
        <span className="bg-card relative size-13 shrink-0 overflow-hidden rounded-md border">
          {provider && (
            <Image
              src={provider.logoUrl}
              alt={provider.name}
              fill
              className="object-contain p-1.5"
            />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body-lg md:text-h6 truncate font-extrabold">
            {method.accountNumber}
          </p>
          <p className="text-label text-muted-foreground truncate">
            {providerLabel(provider)} · a.n. {method.accountName}
          </p>
          {method.qrUrl && (
            <a
              href={method.qrUrl}
              target="_blank"
              rel="noreferrer"
              className="text-label text-primary font-bold hover:underline"
            >
              Lihat QR
            </a>
          )}
        </div>
        {onEdit && (
          <Button variant="outline" size="md" onClick={onEdit}>
            Edit
          </Button>
        )}
      </div>
      {errors.map((e) => (
        <FieldError key={e}>{e}</FieldError>
      ))}
    </div>
  );
}

function MethodForm({
  editing,
  provider,
  onCancel,
  onSaved,
}: {
  editing: NonNullable<Editing>;
  provider: PaymentProvider | undefined;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { po } = usePo();
  const [accountNumber, setAccountNumber] = useState(
    editing.method?.accountNumber ?? "",
  );
  const [accountName, setAccountName] = useState(
    editing.method?.accountName ?? "",
  );
  const [qrUrl, setQrUrl] = useState(editing.method?.qrUrl ?? "");
  // Pratinjau baru dimuat setelah kolom ditinggalkan, bukan tiap ketikan,
  // supaya tidak kena batas request Google Drive (429).
  const [previewUrl, setPreviewUrl] = useState(qrUrl);
  const isQris = provider?.type === "QRIS";
  const [saving, setSaving] = useState(false);
  // Error baru ditampilkan setelah kolom ditinggalkan atau Simpan ditekan.
  const [touched, setTouched] = useState({
    number: false,
    name: false,
    qr: false,
  });
  const ready = accountNumber.trim() && accountName.trim();
  const qrError = isQris ? checkQrUrl(qrUrl) : null;
  const numberError = checkAccountNumber(provider?.type, accountNumber);
  const nameError = checkAccountName(accountName);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function save() {
    setSaving(true);
    const body = {
      providerCode: editing.code,
      accountNumber: accountNumber.trim(),
      accountName: accountName.trim(),
      // QRIS belum bisa unggah gambar, jadi pakai link (mis. Google Drive).
      qrUrl: isQris ? qrUrl.trim() : null,
    };
    try {
      if (editing.method)
        await updatePaymentMethod(po.id, editing.method.id, body);
      else await createPaymentMethod(po.id, body);
      onSaved();
    } catch (e) {
      setSaving(false);
      if (!(e instanceof ApiError && e.status === 401)) toastSaveFailed(save);
    }
  }

  async function remove() {
    if (!editing.method) return;
    setDeleting(true);
    try {
      await deletePaymentMethod(po.id, editing.method.id);
      setConfirming(false);
      onSaved();
    } catch (e) {
      setDeleting(false);
      if (!(e instanceof ApiError && e.status === 401)) toastSaveFailed(remove);
    }
  }

  const id = editing.method?.id ?? editing.code;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTouched({ number: true, name: true, qr: true });
        if (ready && !numberError && !nameError && !qrError) save();
      }}
      className="border-primary flex flex-col gap-3 rounded-lg border-2 p-3.5"
    >
      <p className="text-body font-extrabold">{providerLabel(provider)}</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`number-${id}`} required>
          {isQris ? "Nomor penanggung jawab" : "Nomor"}
        </Label>
        <Input
          id={`number-${id}`}
          value={accountNumber}
          inputMode={isQris ? "tel" : "numeric"}
          aria-invalid={touched.number && !!numberError}
          onChange={(e) => setAccountNumber(e.target.value)}
          onBlur={() => setTouched({ ...touched, number: true })}
        />
        {touched.number && numberError && (
          <FieldError>{numberError}</FieldError>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`name-${id}`} required>
          Atas nama
        </Label>
        <Input
          id={`name-${id}`}
          value={accountName}
          aria-invalid={touched.name && !!nameError}
          onChange={(e) => setAccountName(e.target.value)}
          onBlur={() => setTouched({ ...touched, name: true })}
        />
        {touched.name && nameError && <FieldError>{nameError}</FieldError>}
      </div>
      {isQris && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`qr-${id}`} required>
            Link gambar QR
          </Label>
          <Input
            id={`qr-${id}`}
            value={qrUrl}
            inputMode="url"
            placeholder="https://drive.google.com/…"
            aria-invalid={touched.qr && !!qrError}
            onChange={(e) => setQrUrl(e.target.value)}
            onBlur={() => {
              setTouched({ ...touched, qr: true });
              setPreviewUrl(qrUrl.trim());
            }}
          />
          {touched.qr && qrError ? (
            <FieldError>{qrError}</FieldError>
          ) : (
            <p className="text-caption text-muted-foreground">
              Dari Google Drive? Pastikan aksesnya &ldquo;Siapa saja yang
              memiliki link&rdquo;.
            </p>
          )}
          {previewUrl && !checkQrUrl(previewUrl) && (
            <span className="bg-card relative size-32 overflow-hidden rounded-md border">
              <Image
                src={imageLinkSrc(previewUrl)}
                alt="Pratinjau QR"
                fill
                unoptimized
                className="object-contain p-1.5"
              />
              <ImageViewer src={imageLinkSrc(previewUrl)} alt="QR QRIS" />
            </span>
          )}
        </div>
      )}
      <div className="flex gap-2.5">
        <Button
          type="button"
          variant="outline"
          size="md"
          className="flex-1"
          onClick={onCancel}
        >
          Batal
        </Button>
        <Button
          type="submit"
          size="md"
          className="flex-1"
          disabled={!ready || saving}
        >
          Simpan
        </Button>
      </div>
      {editing.method && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="destructive"
            size="md"
            onClick={() => setConfirming(true)}
          >
            <Trash2Icon className="size-4" />
            Hapus
          </Button>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={`Hapus ${providerLabel(provider)}?`}
            confirmLabel="Hapus"
            pending={deleting}
            onConfirm={remove}
          />
        </div>
      )}
    </form>
  );
}
