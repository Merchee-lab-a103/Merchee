"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { PlusIcon, XIcon } from "lucide-react";
import type { PortalVendorQuote } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { addWorkDays } from "@/lib/vendor-directory";
import {
  displayDate,
  jakartaDay,
  rupiah,
  tierTotal,
  type Item,
  type Offer,
  type Tier,
} from "./model";
import {
  DesignFiles,
  ReasonDialog,
  useVendorMutation,
  VendorHeading,
  type DesignFile,
} from "./portal-ui";
import { card, mobileActions } from "./styles";

export type QuoteSummary = {
  id: string;
  title: string;
  dueDate: string;
  items: Item[];
};

export function QuoteDetail({
  quote,
  closedDates,
  files,
  requests,
}: {
  quote: PortalVendorQuote;
  /** Tanggal tutup di Ketersediaan, untuk tanggal sampai awal. */
  closedDates: string[];
  files: DesignFile[];
  requests: QuoteSummary[];
}) {
  const { submit, busy, message } = useVendorMutation(`penawaran/${quote.id}`);
  const offer = quote.offer as unknown as Offer | null;
  const items = quote.items as unknown as Item[];
  // Isian awal dari Ketersediaan saat PIC meminta penawaran; vendor tinggal
  // mengubah kalau ada ketentuan khusus.
  const rule = items.find((item) => item.rule)?.rule;
  const [tiers, setTiers] = useState<Tier[]>(
    offer?.tiers ?? [
      rule
        ? { minimum: rule.minimum, price: rule.price }
        : { minimum: 1, price: 0 },
    ],
  );
  const [delivery, setDelivery] = useState(
    () =>
      offer?.delivery ??
      (rule ? addWorkDays(jakartaDay(), rule.days, closedDates) : ""),
  );
  const [dp, setDp] = useState(String(offer?.dp ?? ""));
  const [asking, setAsking] = useState(false);
  const quantity = items.reduce((sum, item) => sum + item.qty, 0);
  const editable = quote.state === "OPEN";
  const total = editable ? tierTotal(tiers, quantity) : (offer?.total ?? null);
  const rows = editable ? tiers : (offer?.tiers ?? []);
  const unique = (values: string[]) =>
    [...new Set(values.filter(Boolean))].join(" · ");
  function updateTier(index: number, field: keyof Tier, value: string) {
    setTiers((current) =>
      current.map((row, position) =>
        position === index ? { ...row, [field]: Number(value) } : row,
      ),
    );
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit({ action: "send", tiers, delivery, dp: dp ? Number(dp) : 0 });
  }
  const actions = editable && (
    <div className={cn(mobileActions, "grid-cols-[auto_1fr]")}>
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => setAsking(true)}
        className="max-md:border-destructive/40 max-md:text-destructive"
      >
        Tolak
      </Button>
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title="Tolak permintaan penawaran?"
        placeholder="Contoh: bahan yang diminta sedang kosong"
        confirm="Tolak permintaan"
        busy={busy}
        message={message}
        onConfirm={(reason) => submit({ action: "reject", reason })}
      />
      <Button
        type="submit"
        form="vendor-quote"
        disabled={busy || total === null}
      >
        Kirim penawaran →
      </Button>
    </div>
  );
  return (
    <>
      <VendorHeading
        title={quote.title}
        actions={actions}
        back={{
          href: "/vendor/penawaran",
          label: "Penawaran",
          context: quote.title,
        }}
      >
        <p className="text-foreground-secondary text-label">
          Sampai sebelum {displayDate(quote.dueDate)}
        </p>
      </VendorHeading>
      {requests.length > 0 && (
        <nav
          aria-label="Permintaan penawaran"
          className="hidden flex-wrap gap-3 md:flex"
        >
          {requests.map((request) => (
            <Link
              key={request.id}
              href={`/vendor/penawaran/${request.id}`}
              aria-current={request.id === quote.id ? "page" : undefined}
              className="bg-card aria-[current=page]:border-primary aria-[current=page]:shadow-card-raised rounded-lg border px-4.5 py-3"
            >
              <strong className="text-body-sm block">{request.title}</strong>
              <span className="text-muted-foreground text-label">
                {request.items.reduce((sum, item) => sum + item.qty, 0)} pcs ·
                sebelum {displayDate(request.dueDate)}
              </span>
            </Link>
          ))}
        </nav>
      )}
      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,2.9fr)] lg:gap-5">
        <section className={`${card} grid gap-3`}>
          <h2 className="text-h6 md:text-h5">Yang diminta</h2>
          <dl className="text-body-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 md:grid-cols-[74px_1fr]">
            <dt className="text-foreground-secondary">Barang</dt>
            <dd className="text-right font-bold md:text-left">
              {unique(items.map((i) => i.name))}
            </dd>
            <dt className="text-foreground-secondary">Jumlah</dt>
            <dd className="text-right font-bold md:text-left">
              {quantity} pcs
            </dd>
            <dt className="text-foreground-secondary">Varian</dt>
            <dd className="text-right font-bold md:text-left">
              {unique(items.map((i) => i.variant)) || "—"}
            </dd>
            <dt className="text-foreground-secondary">Sampai</dt>
            <dd className="text-right font-bold md:text-left">
              Sebelum {displayDate(quote.dueDate)}
            </dd>
          </dl>
          <DesignFiles files={files} action="Lihat" previews />
        </section>
        {quote.state === "REJECTED" ? (
          <div className={card}>
            <p className="font-semibold">Permintaan ditolak.</p>
            {quote.rejectReason && (
              <p className="text-body-sm text-foreground-secondary mt-1 wrap-break-word">
                Alasan: {quote.rejectReason}
              </p>
            )}
          </div>
        ) : (
          <form
            id="vendor-quote"
            className={`${card} border-primary grid gap-3.5 border-2`}
            onSubmit={save}
          >
            <h2 className="text-h6 md:text-h5">
              {editable ? "Penawaran kamu" : "Penawaran terkirim"}
            </h2>
            <div className="grid gap-2">
              <p className="text-body-sm font-bold">Harga per pcs</p>
              {rows.map((tier, index) => (
                <div
                  key={index}
                  className="text-label text-foreground-secondary grid min-w-0 grid-cols-[auto_minmax(0,4.5rem)_auto_minmax(0,1fr)_auto] items-center gap-1.5 sm:gap-2.5"
                >
                  <span>Mulai</span>
                  <Input
                    aria-label={`Jumlah minimal tingkat ${index + 1}`}
                    required
                    type="number"
                    min={1}
                    disabled={!editable}
                    className="px-2.5"
                    value={tier.minimum || ""}
                    onChange={(e) =>
                      updateTier(index, "minimum", e.target.value)
                    }
                  />
                  <span>pcs</span>
                  <div className="relative min-w-0">
                    <span
                      aria-hidden="true"
                      className="text-accent-foreground text-body-sm pointer-events-none absolute inset-y-0 left-2.5 flex items-center font-extrabold"
                    >
                      Rp
                    </span>
                    <Input
                      aria-label={`Harga per pcs tingkat ${index + 1}`}
                      required
                      inputMode="numeric"
                      pattern="[0-9.]+"
                      disabled={!editable}
                      value={
                        tier.price ? tier.price.toLocaleString("id-ID") : ""
                      }
                      className="text-accent-foreground pr-1.5 pl-8 font-extrabold"
                      onChange={(e) =>
                        updateTier(
                          index,
                          "price",
                          e.target.value.replace(/\D/g, ""),
                        )
                      }
                    />
                  </div>
                  {editable && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={tiers.length === 1}
                      aria-label={`Hapus tingkat ${index + 1}`}
                      className="bg-muted rounded-md max-sm:size-8"
                      onClick={() =>
                        setTiers((current) =>
                          current.filter((_, position) => position !== index),
                        )
                      }
                    >
                      <XIcon className="size-4" />
                    </Button>
                  )}
                </div>
              ))}
              {editable && (
                <Button
                  type="button"
                  variant="dashed"
                  size="sm"
                  className="justify-self-start"
                  disabled={tiers.length >= 30}
                  onClick={() =>
                    setTiers((current) => [
                      ...current,
                      { minimum: 0, price: 0 },
                    ])
                  }
                >
                  <PlusIcon /> Tingkat harga
                </Button>
              )}
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2.5 border-t pt-3.5 md:grid-cols-[2fr_1fr]">
              <label className="text-foreground-secondary text-label grid gap-1">
                Bisa sampai
                <Input
                  required
                  type="date"
                  disabled={!editable}
                  value={editable ? delivery : (offer?.delivery ?? "")}
                  onChange={(e) => setDelivery(e.target.value)}
                />
              </label>
              <label className="text-foreground-secondary text-label grid gap-1">
                DP (%)
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!editable}
                  value={editable ? dp : (offer?.dp ?? "")}
                  onChange={(e) => setDp(e.target.value)}
                />
              </label>
              {delivery > quote.dueDate && (
                <p role="status" className="text-warning text-label col-span-2">
                  Tanggal melewati batas customer.
                </p>
              )}
            </div>
            <div className="md:bg-foreground md:text-card flex flex-wrap items-baseline justify-between gap-1.5 border-t pt-3 md:rounded-lg md:border-0 md:px-5 md:py-4">
              <p className="text-label">
                Untuk {quantity} pcs
                {total !== null &&
                  quantity > 0 &&
                  ` · ${rupiah(total / quantity)}/pcs`}
              </p>
              <strong className="text-title-lg md:text-h3">
                {total === null ? "Belum ada harga yang sesuai" : rupiah(total)}
              </strong>
            </div>
          </form>
        )}
      </div>
      <p role="status" className="text-body-sm empty:hidden">
        {message}
      </p>
    </>
  );
}
