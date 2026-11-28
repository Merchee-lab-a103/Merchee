"use client";

import { useState } from "react";
import Image from "next/image";
import { ChevronRightIcon, XIcon } from "lucide-react";

import { ImageViewer } from "@/components/image-viewer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { paymentProofSrc, verifyOrder } from "@/lib/api/endpoints";
import type { ProofToReview } from "@/lib/api/types";
import { rupiah, shortDateTime } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";

export function ProofReview({
  poId,
  proof,
  position,
  total,
  next,
  orderSummary,
  onSkip,
  onResolved,
  onClose,
}: {
  poId: string;
  proof: ProofToReview;
  position: number;
  total: number;
  /** Bukti sesudah ini, `null` kalau ini yang terakhir. */
  next: ProofToReview | null;
  orderSummary?: string;
  onSkip: () => void;
  /** Sudah diterima/ditolak, induk lanjut ke bukti berikutnya. */
  onResolved: (orderId: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [reasonMissing, setReasonMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  async function decide(action: "APPROVE" | "REJECT") {
    const rejectionReason = reason.trim();
    if (action === "REJECT" && !rejectionReason) {
      setReasonMissing(true);
      return;
    }
    setSaving(true);
    try {
      await verifyOrder(
        poId,
        proof.id,
        action === "APPROVE" ? { action } : { action, rejectionReason },
      );
      onResolved(proof.id);
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && e.status === 401) return;
      // Sudah dicek dari tab lain
      if (e instanceof ApiError && e.code === "INVALID_STATUS")
        onResolved(proof.id);
      else toastSaveFailed(() => decide(action));
    }
  }

  const counter = `${position} dari ${total}`;
  const skip = total > 1 && (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Lewati, ke bukti berikutnya"
      title="Lewati"
      disabled={saving}
      onClick={onSkip}
      className="bg-muted rounded-full"
    >
      <ChevronRightIcon />
    </Button>
  );
  const after = next
    ? `${next.buyerName} · ${total - 1} bukti lagi`
    : "Ini bukti terakhir.";
  const uploaded = proof.uploadedAt ? shortDateTime(proof.uploadedAt) : "–";
  const src = paymentProofSrc(proof.id);

  return (
    <aside
      aria-label="Cek bukti"
      className="bg-background md:bg-card md:shadow-card fixed inset-0 z-50 flex flex-col md:sticky md:inset-auto md:top-8 md:z-auto md:gap-4 md:rounded-xl md:border md:p-5"
    >
      {/* Mobile */}
      <div className="bg-card flex items-center gap-2 border-b px-2 py-2 md:hidden">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Tutup"
          onClick={onClose}
        >
          <XIcon />
        </Button>
        <h2 className="text-title-lg">Cek bukti</h2>
        <span className="text-body-sm text-foreground-secondary ml-auto font-bold">
          {counter}
        </span>
        {skip}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 md:contents">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-h4 md:text-h6">{proof.buyerName}</p>
            <p className="text-body-sm text-foreground-secondary">
              {proof.subsectionName}
              {orderSummary && (
                <span className="md:hidden"> · {orderSummary}</span>
              )}
            </p>
          </div>
          <div className="hidden items-center gap-2 md:flex">
            <Badge variant="warning">{counter}</Badge>
            {skip}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Tutup panel"
              title="Tutup"
              onClick={onClose}
              className="rounded-full"
            >
              <XIcon />
            </Button>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2.5 md:hidden">
          <Fact label="Harus dibayar" value={rupiah(proof.totalAmount)} />
          <Fact label="Diunggah" value={uploaded} />
        </dl>

        <div className="bg-muted relative aspect-3/4 w-full shrink-0 overflow-hidden rounded-lg border md:aspect-5/4">
          <Image
            src={src}
            alt={`Bukti transfer ${proof.buyerName}`}
            fill
            unoptimized
            className="object-contain"
          />
          <ImageViewer src={src} alt={`Bukti transfer ${proof.buyerName}`} />
        </div>

        <dl className="text-body-sm hidden flex-col gap-1.5 md:flex">
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-secondary">Harus dibayar</dt>
            <dd className="text-h6">{rupiah(proof.totalAmount)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-secondary">Diunggah</dt>
            <dd className="font-bold">{uploaded}</dd>
          </div>
        </dl>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`reason-${proof.id}`}>Alasan kalau ditolak</Label>
          <Input
            id={`reason-${proof.id}`}
            value={reason}
            placeholder="Contoh: nominal kurang Rp10.000"
            aria-invalid={reasonMissing || undefined}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonMissing(false);
            }}
          />
          {reasonMissing && <FieldError>Isi alasan penolakan.</FieldError>}
        </div>

        <p className="text-label text-foreground-secondary text-center md:hidden">
          {next ? `Berikutnya: ${after}` : after}
        </p>
      </div>

      <div className="bg-card flex gap-2.5 border-t px-4 pt-3 pb-4 md:border-0 md:p-0">
        <Button
          variant="destructive"
          size="lg"
          disabled={saving}
          onClick={() => decide("REJECT")}
          className="flex-1 md:flex-none md:px-8"
        >
          Tolak
        </Button>
        <Button
          size="lg"
          disabled={saving}
          onClick={() => decide("APPROVE")}
          className="flex-1"
        >
          Terima
        </Button>
      </div>

      <p className="text-caption text-foreground-secondary hidden text-center md:block">
        {next ? `Habis ini otomatis lanjut ke ${after}` : after}
      </p>
    </aside>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card flex flex-col gap-0.5 rounded-lg border p-3">
      <dt className="text-label text-foreground-secondary">{label}</dt>
      <dd className="text-h6">{value}</dd>
    </div>
  );
}
