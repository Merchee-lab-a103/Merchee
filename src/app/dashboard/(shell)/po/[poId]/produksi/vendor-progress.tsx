"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckIcon,
  CircleAlertIcon,
  ClockIcon,
  CreditCardIcon,
  MessageCircleIcon,
  PackageIcon,
  SendIcon,
  UploadIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import { payVendor } from "@/lib/api/endpoints";
import type { ArrivalRow, Production } from "@/lib/api/types";
import { productStatus, shortageText } from "@/lib/arrival-form";
import { rupiah, shortDate } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import {
  ActionLink,
  Alert,
  BankAccountBox,
  Card,
  CardHeader,
  chatLink,
  Done,
  Line,
  ProofLink,
  ProofPicker,
  StageBar,
} from "../vendor-card";

export type ProductionVendor = Production["vendorOrders"][number];

/** Baris barang datang milik satu vendor. */
export const vendorRows = (vendor: ProductionVendor, rows: ArrivalRow[]) =>
  rows.filter((r) => vendor.items.some((i) => i.productId === r.productId));

/** Semua barang vendor ini sudah tercatat datang lengkap. */
export const arrivedAll = (vendor: ProductionVendor, rows: ArrivalRow[]) =>
  productStatus(vendorRows(vendor, rows)).kind === "COMPLETE";

/**
 * Status pelunasan dari vendor Merchee
 */
function finalState(vendor: ProductionVendor) {
  const hasFinal =
    vendor.paymentScheme === "DP_50" &&
    vendor.totalCost - vendor.payNowAmount > 0;
  const status = !hasFinal
    ? "NONE"
    : (vendor.progress?.final.status ??
      (vendor.paymentStatus === "PAID" ? "CONFIRMED" : "UNPAID"));
  return {
    hasFinal,
    status,
    note: vendor.progress?.final.note,
    payable:
      hasFinal &&
      vendor.paymentStatus === "DP_PAID" &&
      (status === "UNPAID" || status === "NOT_RECEIVED"),
  };
}

/**
 * Kartu satu vendor atau toko di Produksi. Tahap vendor Merchee, barang
 * datang, dan pelunasan dalam baris berikon; satu tombol utama per keadaan.
 */
export function ProductionCard({
  vendor,
  rows,
  poId,
  poTitle,
  readOnly,
  canRecord,
  onRecord,
  onPaid,
}: {
  vendor: ProductionVendor;
  /** Baris barang datang milik vendor ini. */
  rows: ArrivalRow[];
  poId: string;
  poTitle: string;
  readOnly: boolean;
  /** Barang datang boleh dicatat (semua vendor terkirim, lokasi terisi). */
  canRecord: boolean;
  onRecord: () => void;
  onPaid: () => void;
}) {
  const [paying, setPaying] = useState(false);
  const [proof, setProof] = useState<{ url: string; name: string } | null>(
    null,
  );
  const [sending, setSending] = useState(false);
  const { progress } = vendor;
  const arrival = productStatus(rows);
  const received = rows.reduce((sum, r) => sum + (r.receivedQty ?? 0), 0);
  const promised = rows.reduce((sum, r) => sum + r.promisedQty, 0);
  const final = finalState(vendor);
  const rest = vendor.totalCost - vendor.payNowAmount;
  const shortage = arrival.kind === "SHORT";
  const complete = arrival.kind === "COMPLETE";
  const canPay = !readOnly && final.payable;
  const record = !readOnly && canRecord;
  const chat = chatLink(vendor, poTitle);
  const router = useRouter();

  async function send() {
    if (!proof || sending) return;
    setSending(true);
    try {
      await payVendor(poId, vendor.id, proof.url);
      setProof(null);
      setPaying(false);
      toast.add({
        title: progress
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

  // Tahap vendor Merchee: ruas yang sudah tercapai dari 5 tahap.
  const stageCount = progress?.stages.length ?? 0;
  const stageDone = !progress
    ? 0
    : progress.state === "DONE"
      ? stageCount
      : Math.max(0, progress.current + 1);
  const shipped = stageCount > 0 && stageDone === stageCount;
  const stageLine = progress && (
    <>
      <Line
        icon={shipped ? CheckIcon : ClockIcon}
        label={
          progress.current < 0
            ? "Vendor belum konfirmasi DP"
            : progress.stages[Math.min(progress.current, stageCount - 1)].label
        }
        value={`${stageDone}/${stageCount}`}
      />
      <StageBar done={stageDone} total={stageCount} />
    </>
  );
  const arrivalLine = shortage ? (
    <>
      <Line
        icon={CircleAlertIcon}
        label={rows
          .filter(
            (r) => r.receivedQty !== null && r.receivedQty < r.promisedQty,
          )
          .map((r) => shortageText(r, r.promisedQty - r.receivedQty!))
          .join(" · ")}
        value={`${received}/${promised}`}
        danger
      />
      {progress &&
        (progress.replacementSentAt ? (
          <Line
            icon={SendIcon}
            label="Susulan dikirim"
            value={shortDate(progress.replacementSentAt)}
          />
        ) : (
          <Line icon={CheckIcon} label="Vendor sudah melihat" />
        ))}
    </>
  ) : (
    <Line
      icon={complete ? CheckIcon : PackageIcon}
      label="Barang datang"
      value={`${received}/${promised}`}
    />
  );
  const finalProof = vendor.finalProofUrl && (
    <ProofLink
      src={vendor.finalProofUrl}
      alt={`Bukti pelunasan ${vendor.vendorName}`}
    />
  );

  // 1 · Vendor Merchee belum mengonfirmasi DP: produksi belum mulai. Kalau
  // vendor bilang DP belum masuk, bukti baru dikirim dari Bayar vendor.
  if (progress?.state === "DP") {
    const unreceivedDp = progress.dp.status === "NOT_RECEIVED";
    const payment = vendor.dpPercent >= 100 ? "Pembayaran" : "DP";
    return (
      <Card>
        <CardHeader
          vo={vendor}
          badge={
            unreceivedDp ? (
              <Badge variant="destructive">{payment} belum masuk</Badge>
            ) : (
              <Badge variant="warning">Menunggu DP</Badge>
            )
          }
        />
        {unreceivedDp && (
          <Alert
            title={`Vendor bilang ${payment.toLowerCase()} belum masuk`}
            note={progress.dp.note}
          />
        )}
        <div className="flex flex-col gap-2.5">
          {stageLine}
          {arrivalLine}
        </div>
        {unreceivedDp && !readOnly && (
          <ActionLink
            icon={UploadIcon}
            onClick={() => router.push(`/dashboard/po/${poId}/bayar-vendor`)}
          >
            Kirim bukti baru
          </ActionLink>
        )}
        {chat && (
          <ActionLink icon={MessageCircleIcon} href={chat}>
            Chat vendor
          </ActionLink>
        )}
      </Card>
    );
  }

  // 7–9 · Pelunasan: unggah bukti, menunggu konfirmasi, atau dibilang belum masuk.
  const pending = final.status === "PENDING";
  const unreceived = final.status === "NOT_RECEIVED";
  if (pending || (canPay && (paying || unreceived)))
    return (
      <Card>
        <CardHeader
          vo={vendor}
          badge={
            pending ? (
              <Badge variant="warning">Menunggu konfirmasi</Badge>
            ) : unreceived ? (
              <Badge variant="destructive">Belum masuk</Badge>
            ) : (
              <Badge>Bayar pelunasan</Badge>
            )
          }
        />
        {unreceived && (
          <Alert
            title="Vendor bilang pelunasan belum masuk"
            note={final.note}
          />
        )}
        <div className="flex flex-col gap-2.5">
          {arrivalLine}
          {pending ? (
            <Line
              icon={ClockIcon}
              label="Pelunasan dikirim"
              value={rupiah(rest)}
            />
          ) : (
            <Line
              icon={CreditCardIcon}
              label="Pelunasan"
              value={rupiah(rest)}
              strong
            />
          )}
        </div>
        {pending ? (
          finalProof
        ) : (
          <>
            {progress && vendor.bankAccount && (
              <BankAccountBox account={vendor.bankAccount} />
            )}
            <ProofPicker
              primary
              poId={poId}
              proofUrl={proof?.url}
              proofName={proof?.name}
              alt={`Bukti pelunasan ${vendor.vendorName}`}
              label={
                unreceived
                  ? "Upload ulang bukti pelunasan"
                  : "Upload bukti pelunasan"
              }
              onUploaded={(url, name) => setProof({ url, name })}
            />
            {proof && (
              <Button size="lg" disabled={sending} onClick={send}>
                {sending
                  ? "Mengirim…"
                  : progress
                    ? "Kirim bukti pelunasan"
                    : "Catat pelunasan"}
              </Button>
            )}
          </>
        )}
      </Card>
    );

  // 10 · Barang lengkap dan pelunasan lunas.
  if (complete && final.status === "CONFIRMED")
    return (
      <Card>
        <CardHeader vo={vendor} badge={<Done label="Selesai" />} />
        <div className="flex flex-col gap-2.5">
          {arrivalLine}
          <Line icon={CheckIcon} label="Pelunasan lunas" value={rupiah(rest)} />
        </div>
        {finalProof}
      </Card>
    );

  const editLink = record && (
    <ActionLink icon={PackageIcon} onClick={onRecord}>
      Ubah catatan
    </ActionLink>
  );

  // 6 · Barang lengkap: pelunasan (kalau ada) jadi aksi utama.
  if (complete)
    return (
      <Card>
        <CardHeader vo={vendor} badge={<Done label="Lengkap" />} />
        <div className="flex flex-col gap-2.5">
          {stageLine}
          {arrivalLine}
          {final.hasFinal && (
            <Line
              icon={CreditCardIcon}
              label="Pelunasan"
              value={rupiah(rest)}
              strong={canPay}
            />
          )}
        </div>
        {editLink}
        {canPay && (
          <Button size="lg" onClick={() => setPaying(true)}>
            Bayar pelunasan
          </Button>
        )}
      </Card>
    );

  // 2–5 · Barang belum datang, datang sebagian, atau kurang.
  return (
    <Card>
      <CardHeader
        vo={vendor}
        badge={
          shortage ? (
            <Badge variant="destructive">Kurang {arrival.missing}</Badge>
          ) : arrival.kind === "PARTIAL" ? (
            <Badge variant="warning">Sebagian</Badge>
          ) : progress ? (
            <Badge>{shipped ? "Dikirim" : "Diproduksi"}</Badge>
          ) : (
            <Badge variant="outline">Belum datang</Badge>
          )
        }
      />
      <div className="flex flex-col gap-2.5">
        {stageLine}
        {arrivalLine}
      </div>
      {canPay && (
        <ActionLink icon={CreditCardIcon} onClick={() => setPaying(true)}>
          Bayar pelunasan · {rupiah(rest)}
        </ActionLink>
      )}
      {record && (
        <Button size="lg" onClick={onRecord}>
          {arrival.kind === "PENDING" ? "Catat barang datang" : "Ubah catatan"}
        </Button>
      )}
    </Card>
  );
}
