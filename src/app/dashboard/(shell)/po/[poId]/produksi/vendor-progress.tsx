"use client";

import { useState } from "react";
import { CheckIcon } from "lucide-react";

import { ImageViewer } from "@/components/image-viewer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { payVendor } from "@/lib/api/endpoints";
import type { Production } from "@/lib/api/types";
import { copyText } from "@/lib/copy-text";
import { rupiah, shortDate, shortDateTime, waLink } from "@/lib/format";
import type { PaymentState, VendorProgress } from "@/lib/production-progress";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

import { ProofPicker } from "../bayar-vendor/vendor-panel";

export type ProductionVendor = Production["vendorOrders"][number];

/** Ringkasan status vendor di kartu kecil. */
export function progressLabel(progress: VendorProgress) {
  if (progress.state === "NEW") return "Menunggu vendor menerima";
  if (progress.state === "DP") return "Menunggu konfirmasi DP";
  if (progress.state === "REJECTED") return "Pesanan ditolak vendor";
  if (progress.state === "DONE") return "Selesai · lunas";
  const stage = progress.stages[progress.current];
  return `${stage.label} · tahap ${progress.current + 1} dari ${progress.stages.length}`;
}

export function chatLink(vendor: ProductionVendor, poTitle: string) {
  return vendor.whatsapp
    ? waLink(vendor.whatsapp, `Halo ${vendor.vendorName}, saya PIC ${poTitle}.`)
    : null;
}

/** Hi-fi 32: detail satu vendor (tahap produksi, DP, dan pelunasan). */
export function VendorProgressCard({
  vendor,
  poId,
  poTitle,
  shortage,
  readOnly,
  onPaid,
}: {
  vendor: ProductionVendor;
  poId: string;
  poTitle: string;
  /** Ada barang dari vendor ini yang datang kurang. */
  shortage: boolean;
  readOnly: boolean;
  onPaid: () => void;
}) {
  const { progress } = vendor;
  const chat = chatLink(vendor, poTitle);
  return (
    <section className="bg-card flex min-w-0 flex-col gap-4 rounded-xl border p-4 md:gap-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <h2 className="text-h5 md:text-h4">{vendor.vendorName}</h2>
        {progress?.updatedAt && (
          <p className="text-caption text-foreground-secondary md:text-body-sm">
            Update terakhir {shortDateTime(progress.updatedAt)}
          </p>
        )}
      </div>
      <dl className="text-body-sm grid w-fit max-w-full grid-cols-[auto_auto] gap-x-6 gap-y-1.5">
        {vendor.items.map((item) => (
          <div key={item.productName} className="contents">
            <dt className="text-foreground-secondary">{item.productName}</dt>
            <dd className="text-right font-bold">{item.qty} pcs</dd>
          </div>
        ))}
      </dl>

      {progress ? (
        progress.state === "REJECTED" ? (
          <div className="bg-destructive-tint text-destructive text-body-sm flex flex-col gap-1 rounded-lg p-3.5">
            <p className="font-bold">
              {vendor.vendorName} menolak pesanan ini.
            </p>
            {progress.rejectReason && (
              <p className="wrap-break-word">Alasan: {progress.rejectReason}</p>
            )}
            <p>Hubungi vendor untuk mencari jalan keluarnya.</p>
          </div>
        ) : (
          <StageTrack progress={progress} />
        )
      ) : (
        <p className="bg-muted text-body-sm text-foreground-secondary rounded-lg p-3.5">
          {vendor.vendorName} belum memakai akun vendor Merchee, jadi tahap
          produksinya tidak tercatat di sini.
        </p>
      )}

      {progress && progress.shortages.length > 0 && (
        <p className="bg-destructive-tint text-destructive text-body-sm rounded-lg p-3.5 font-bold">
          {progress.shortages
            .map((s) => `Kurang ${s.qty} ${s.name} ${s.variant}`.trim())
            .join(" · ")}
          <span className="text-label block font-semibold">
            {progress.replacementSentAt
              ? `Susulan dikirim vendor ${shortDateTime(progress.replacementSentAt)}`
              : "Vendor sudah melihat kekurangan ini."}
          </span>
        </p>
      )}

      {chat && (
        <Button
          variant="secondary"
          nativeButton={false}
          render={<a href={chat} target="_blank" rel="noreferrer" />}
          className="md:hidden"
        >
          Chat {vendor.vendorName}
        </Button>
      )}

      {vendor.paymentScheme === "DP_50" ? (
        <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start">
          <DpBox vendor={vendor} />
          <FinalBox
            vendor={vendor}
            poId={poId}
            shortage={shortage}
            readOnly={readOnly}
            onPaid={onPaid}
          />
        </div>
      ) : (
        <div className="bg-muted flex flex-wrap items-center justify-between gap-2 rounded-lg p-4">
          <div>
            <p className="text-caption text-foreground-secondary">
              Bayar penuh
            </p>
            <p className="text-h5">{rupiah(vendor.totalCost)}</p>
          </div>
          <div className="flex items-center gap-3">
            {/* Vendor Merchee dibayar penuh: Lunas setelah vendor mengonfirmasi. */}
            {vendor.paymentStatus === "PAID" ? (
              <Badge variant="info">✓ Lunas</Badge>
            ) : (
              <Badge
                variant={
                  progress?.dp.status === "NOT_RECEIVED"
                    ? "destructive"
                    : "warning"
                }
              >
                {paymentText[progress?.dp.status ?? "PENDING"]}
              </Badge>
            )}
            <ProofLink
              url={vendor.proofUrl}
              alt={`Bukti bayar ${vendor.vendorName}`}
            />
          </div>
          <VendorNote payment={progress?.dp} />
        </div>
      )}
    </section>
  );
}

/** Desktop: tahap mendatar; HP: daftar tahap dengan tanggalnya. */
function StageTrack({ progress }: { progress: VendorProgress }) {
  const { stages, current } = progress;
  const since = stages[current]?.at;
  return (
    <div className="flex flex-col gap-2.5">
      {/* Garis jadi item sendiri supaya semua sama panjang, apa pun lebar pil aktifnya. */}
      <ol className="hidden items-center md:flex" aria-label="Tahap produksi">
        {stages.map((stage, i) => [
          i > 0 && (
            <li
              key={`${stage.label}-line`}
              aria-hidden
              className={cn(
                "mx-2 h-0.5 flex-1",
                i <= current ? "bg-foreground" : "bg-border",
              )}
            />
          ),
          <li
            key={stage.label}
            className="flex shrink-0 items-center"
            aria-current={i === current ? "step" : undefined}
          >
            {i < current || progress.state === "DONE" ? (
              <span
                title={`${stage.label}${stage.at ? ` · ${shortDate(stage.at)}` : ""}`}
                className="bg-foreground text-primary-foreground flex size-7 items-center justify-center rounded-full"
              >
                <CheckIcon className="size-3.5" strokeWidth={3} />
              </span>
            ) : i === current ? (
              <span className="border-primary text-label flex h-9 items-center gap-2 rounded-full border-2 pr-3.5 pl-1 font-bold">
                <span className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-full">
                  {i + 1}
                </span>
                {stage.label}
              </span>
            ) : (
              <span
                title={stage.label}
                className="text-caption text-foreground-secondary flex size-7 items-center justify-center rounded-full border-2 font-bold"
              >
                {i + 1}
              </span>
            )}
          </li>,
        ])}
      </ol>
      <p className="text-caption text-foreground-secondary hidden md:block">
        {current < 0
          ? "Produksi mulai setelah vendor menerima pesanan dan mengonfirmasi DP"
          : `${since ? `Sejak ${shortDate(since)} · ` : ""}perkiraan dikirim ${shortDate(progress.dueDate)}`}
      </p>

      <ol className="flex flex-col md:hidden" aria-label="Tahap produksi">
        {stages.map((stage, i) => {
          const done = i < current || progress.state === "DONE";
          const now = i === current && !done;
          return (
            <li
              key={stage.label}
              className="flex items-stretch gap-3"
              aria-current={now ? "step" : undefined}
            >
              <span className="flex flex-col items-center">
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                    done &&
                      "bg-foreground border-foreground text-primary-foreground",
                    now && "bg-primary border-primary",
                  )}
                >
                  {done && <CheckIcon className="size-3.5" strokeWidth={3} />}
                </span>
                {i < stages.length - 1 && (
                  <span
                    className={cn(
                      "min-h-3 w-0.5 flex-1",
                      done ? "bg-foreground" : "bg-border",
                    )}
                  />
                )}
              </span>
              <span className="flex flex-1 justify-between gap-2 pb-3">
                <span
                  className={cn(
                    "text-body-sm font-semibold",
                    now && "text-primary font-bold",
                    !done && !now && "text-foreground-secondary",
                  )}
                >
                  {stage.label}
                </span>
                <span className="text-caption text-foreground-secondary">
                  {done && stage.at
                    ? shortDate(stage.at)
                    : now && stage.at
                      ? `sejak ${shortDate(stage.at)}`
                      : i === stages.length - 1
                        ? `perkiraan ${shortDate(progress.dueDate)}`
                        : ""}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Bukti dibuka sebagai pop-up (seperti "Lihat bukti" di Pesanan). URL unggahan tidak
 * berekstensi, jadi PDF baru ketahuan di pop-up; hanya URL lama berakhiran .pdf
 * yang langsung dibuka di tab baru.
 */
export function ProofLink({
  url,
  alt,
  label = "Lihat bukti",
}: {
  url: string | null | undefined;
  alt: string;
  label?: string;
}) {
  if (!url) return null;
  if (!/\.pdf$/i.test(url))
    return (
      <ImageViewer src={url} alt={alt} label={label} className="self-start" />
    );
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="text-primary text-body-sm font-bold hover:underline"
    >
      {label}
    </a>
  );
}

/** Alasan vendor saat bilang pembayaran belum masuk. */
function VendorNote({ payment }: { payment?: PaymentState }) {
  if (payment?.status !== "NOT_RECEIVED" || !payment.note) return null;
  return (
    <p className="text-caption text-destructive basis-full wrap-break-word">
      Alasan vendor: {payment.note}
    </p>
  );
}

const paymentText: Record<PaymentState["status"], string> = {
  NONE: "Tidak perlu dibayar",
  UNPAID: "Belum dibayar",
  WAITING_ACCEPT: "Menunggu vendor menerima pesanan",
  PENDING: "Menunggu konfirmasi vendor",
  NOT_RECEIVED: "Vendor belum menerima",
  CONFIRMED: "Dikonfirmasi",
};

function DpBox({ vendor }: { vendor: ProductionVendor }) {
  const dp = vendor.progress?.dp;
  return (
    <div className="bg-muted flex flex-col gap-1 rounded-lg p-4">
      <p className="text-caption text-foreground-secondary">
        DP {vendor.dpPercent}%
      </p>
      <p className="text-h5 md:text-h4">{rupiah(vendor.payNowAmount)}</p>
      <p
        className={cn(
          "text-label font-bold",
          !dp || dp.status === "CONFIRMED"
            ? "text-primary"
            : dp.status === "NOT_RECEIVED"
              ? "text-destructive"
              : "text-warning",
        )}
      >
        {!dp
          ? `✓ Dibayar${vendor.sentAt ? ` ${shortDate(vendor.sentAt)}` : ""}`
          : dp.status === "CONFIRMED"
            ? `✓ Dikonfirmasi${dp.at ? ` ${shortDate(dp.at)}` : ""}`
            : paymentText[dp.status]}
      </p>
      <VendorNote payment={dp} />
      <ProofLink url={vendor.proofUrl} alt={`Bukti DP ${vendor.vendorName}`} />
    </div>
  );
}

function FinalBox({
  vendor,
  poId,
  shortage,
  readOnly,
  onPaid,
}: {
  vendor: ProductionVendor;
  poId: string;
  shortage: boolean;
  readOnly: boolean;
  onPaid: () => void;
}) {
  // Bukti yang sudah diunggah tapi belum dikirim; bisa diganti dulu.
  const [proof, setProof] = useState<{ url: string; name: string } | null>(
    null,
  );
  const [sending, setSending] = useState(false);
  const final = vendor.progress?.final;
  const paid = final
    ? final.status === "CONFIRMED"
    : vendor.paymentStatus === "PAID";
  // Vendor berakun Merchee: bisa unggah lagi kalau vendor bilang belum masuk.
  const canUpload =
    !readOnly &&
    vendor.paymentStatus === "DP_PAID" &&
    vendor.progress?.state !== "REJECTED" &&
    (!final || final.status === "UNPAID" || final.status === "NOT_RECEIVED");

  async function send() {
    if (!proof || sending) return;
    setSending(true);
    try {
      await payVendor(poId, vendor.id, proof.url);
      setProof(null);
      toast.add({
        title: vendor.progress
          ? `Bukti pelunasan terkirim ke ${vendor.vendorName}`
          : `Pelunasan ${vendor.vendorName} dicatat`,
        type: "success",
      });
      onPaid();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.status === 409) {
        toast.add({ title: e.message, type: "error" });
        onPaid();
      } else toastSaveFailed(send);
    } finally {
      setSending(false);
    }
  }

  const account = vendor.bankAccount;
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      {/* Badge panjang turun ke baris bawah, bukan keluar kartu. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div>
          <p className="text-caption text-foreground-secondary">Pelunasan</p>
          <p className="text-h5 md:text-h4">
            {rupiah(vendor.totalCost - vendor.payNowAmount)}
          </p>
          {/* Sudah lunas: teks seperti kotak DP, bukan badge. */}
          {paid && (
            <p className="text-label text-primary mt-1 font-bold">
              {`✓ ${final ? "Dikonfirmasi" : "Lunas"}${final?.at ? ` ${shortDate(final.at)}` : ""}`}
            </p>
          )}
        </div>
        {!paid && (
          <Badge
            variant={
              final?.status === "PENDING"
                ? "warning"
                : final?.status === "NOT_RECEIVED"
                  ? "destructive"
                  : "outline"
            }
            className="h-auto min-h-6 text-center whitespace-normal"
          >
            {paymentText[final?.status ?? "UNPAID"]}
          </Badge>
        )}
      </div>
      <VendorNote payment={final} />
      {account && !paid && (
        <div className="bg-muted flex items-center gap-3 rounded-lg p-3">
          <div className="min-w-0 flex-1">
            <p className="text-body font-extrabold">{account.accountNumber}</p>
            <p className="text-caption text-foreground-secondary wrap-break-word">
              {account.providerCode} · a.n. {account.accountName}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              copyText(account.accountNumber, "Nomor rekening disalin")
            }
          >
            Salin
          </Button>
        </div>
      )}
      {canUpload &&
        (shortage ? (
          <p className="text-caption text-foreground-secondary">
            Pelunasan bisa dibayar setelah kekurangan barang beres.
          </p>
        ) : (
          <>
            <ProofPicker
              poId={poId}
              proofUrl={proof?.url}
              proofName={proof?.name}
              alt={`Bukti pelunasan ${vendor.vendorName}`}
              label={
                final?.status === "NOT_RECEIVED"
                  ? "Upload ulang bukti pelunasan"
                  : "Upload bukti pelunasan"
              }
              onUploaded={(url, name) => setProof({ url, name })}
            />
            {proof && (
              <Button disabled={sending} onClick={send}>
                {sending
                  ? "Mengirim…"
                  : vendor.progress
                    ? "Kirim bukti pelunasan"
                    : "Catat pelunasan"}
              </Button>
            )}
          </>
        ))}
      <ProofLink
        url={vendor.finalProofUrl}
        alt={`Bukti pelunasan ${vendor.vendorName}`}
        label="Lihat bukti pelunasan"
      />
    </div>
  );
}
