"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckIcon,
  ClockIcon,
  CreditCardIcon,
  MessageCircleIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { VendorOrder } from "@/lib/api/types";
import { rupiah, shortDate } from "@/lib/format";

import { usePo } from "../po-context";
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
} from "../vendor-card";

/** Bukti yang dipilih PIC sebelum dikirim; disimpan di halaman. */
export type VendorDraft = {
  proofUrl?: string;
  proofName?: string;
};

/** Vendor Merchee: pesanan dan bukti DP masuk ke portal vendor. */
const isMerchee = (vo: VendorOrder) =>
  vo.vendorAccount && vo.paymentScheme !== "ONLINE_STORE";

/**
 * Dari sisi PIC sudah beres: terkirim dan dibayar, dan DP-nya tidak dibilang
 * belum masuk. Sama dengan aturan BE yang membuka Produksi.
 */
export const isSettled = (vo: VendorOrder) =>
  vo.sendStatus === "SENT" &&
  vo.paymentStatus !== "UNPAID" &&
  vo.progress?.dp.status !== "NOT_RECEIVED";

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

/** Status kartu vendor Merchee, dari pesanan dan konfirmasi vendor. */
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
        <Alert
          title={`Vendor bilang ${full ? "pembayaran" : "DP"} belum masuk`}
          note={dp?.note}
        />
      )}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-1.5">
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
          {vo.dpBreakdown && <DpBreakdown rows={vo.dpBreakdown} />}
        </div>
        {!full && (
          <Line
            icon={status === "PAID" ? CheckIcon : ClockIcon}
            label="Pelunasan"
            value={rupiah(rest)}
          />
        )}
      </div>
      {status === "PAY" && !readOnly && <MinimumWarning vo={vo} />}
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
 * "Lihat hitungan" di bawah DP gabungan: persen DP tiap barang dari subtotalnya,
 * supaya jelas kenapa persennya mis. 37%.
 */
function DpBreakdown({
  rows,
}: {
  rows: NonNullable<VendorOrder["dpBreakdown"]>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2 pl-6.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="text-primary text-caption focus-visible:ring-ring w-fit rounded-sm font-bold outline-none hover:underline focus-visible:ring-4"
      >
        {open ? "Tutup hitungan" : "Lihat hitungan"}
      </button>
      {open && (
        <ul className="bg-accent/60 text-caption flex flex-col gap-1.5 rounded-lg p-3">
          {rows.map((row, index) => (
            <li key={index} className="flex justify-between gap-3">
              <span className="text-foreground-secondary min-w-0">
                {row.productName} · {row.percent}% dari {rupiah(row.subtotal)}
              </span>
              <span className="shrink-0 font-bold">
                {rupiah(Math.round(row.amount))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Pesanan di bawah minimal order penawaran vendor. Tombol kirim tetap aktif:
 * PIC mungkin sudah sepakat dengan vendor lewat chat.
 */
function MinimumWarning({ vo }: { vo: VendorOrder }) {
  const { po } = usePo();
  if (!vo.belowMinimum.length) return null;
  const chat = chatLink(vo, po.title);
  const many = vo.belowMinimum.length > 1;
  return (
    <>
      <Alert
        tone="warning"
        title="Di bawah minimal order vendor."
        note={vo.belowMinimum
          .map(
            (b) =>
              `Pesanan ${many ? `${b.productName} ` : ""}${b.qty} pcs, minimal ${b.minimum} pcs.`,
          )
          .join(" ")}
      />
      {chat && (
        <ActionLink icon={MessageCircleIcon} href={chat}>
          Chat vendor
        </ActionLink>
      )}
    </>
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
