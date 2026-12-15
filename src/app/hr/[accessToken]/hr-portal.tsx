"use client";

import { useState } from "react";
import Image from "next/image";
import { useParams } from "next/navigation";
import {
  ArrowLeftIcon,
  CheckIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";

import { BottomBar } from "@/components/bottom-bar";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  MemberList,
  ProgressBar,
  useClaimToggle,
} from "@/components/claim-list";
import { LoadError } from "@/components/load-failed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/client";
import {
  confirmHrReceipt,
  getHrSubsection,
  hrClaimAll,
  hrSetClaim,
} from "@/lib/api/endpoints";
import type { HrSubsection, Shortage } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { shortDate, waLink } from "@/lib/format";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

/** "Joachim Susatiyo" → "Joachim" */
const firstName = (name: string) => name.trim().split(/\s+/)[0];

type View = "receive" | "members" | "share";

/**
 * Halaman HR bidang. Dibuka lewat link khusus dari PIC (`/hr/{token}`), tanpa
 * login. Desktop: dua kolom, info dan tombol di kiri, daftar di kanan.
 */
export function HrPortal() {
  const { accessToken } = useParams<{ accessToken: string }>();
  const { data, error, reload } = useApi(`hr:${accessToken}`, () =>
    getHrSubsection(accessToken),
  );
  const [view, setView] = useState<View | null>(null);

  if (error)
    return (
      <LoadError
        error={error}
        title="Link tidak bisa dibuka"
        onRetry={reload}
      />
    );
  if (!data)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );

  const isReceived = data.receivedConfirmed;
  const current = view ?? (isReceived ? "share" : "receive");

  if (current === "members")
    return (
      <div className="flex flex-col gap-4 md:mx-auto md:w-full md:max-w-2xl">
        <Button
          variant="link"
          onClick={() => setView(null)}
          className="text-body-sm self-start"
        >
          <ArrowLeftIcon />
          Kembali
        </Button>
        <Brand data={data} />
        <h1 className="text-h2">Isi paket per anggota</h1>
        <div className="bg-card shadow-card rounded-2xl border px-4">
          <MemberList members={data.members} />
        </div>
      </div>
    );

  if (current === "share")
    return <ShareView data={data} token={accessToken} onReload={reload} />;

  return (
    <ReceiveView
      data={data}
      token={accessToken}
      onMembers={() => setView("members")}
      onReceived={() => {
        setView("share");
        reload();
      }}
    />
  );
}

function Brand({ data }: { data: HrSubsection }) {
  return (
    <div className="text-label text-accent-foreground flex items-center gap-1.5 font-extrabold">
      <Image
        src="/logo.svg"
        alt=""
        width={24}
        height={24}
        className="shrink-0 rounded-sm"
      />
      <span className="min-w-0">
        {[data.organizationName, data.poTitle].filter(Boolean).join(" · ")}
      </span>
    </div>
  );
}

/** "Merch {bidang} siap diambil": konfirmasi barang dari PIC sudah diterima. */
function ReceiveView({
  data,
  token,
  onMembers,
  onReceived,
}: {
  data: HrSubsection;
  token: string;
  onMembers: () => void;
  onReceived: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [reporting, setReporting] = useState(false);
  const when = [
    data.distributionDate && shortDate(data.distributionDate),
    data.distributionLocation,
  ]
    .filter(Boolean)
    .join(" · ");

  async function confirm(shortages: Shortage[] = []) {
    setSaving(true);
    try {
      await confirmHrReceipt(token, shortages);
      if (shortages.length)
        toast.add({
          title: "Laporan kekurangan terkirim ke PIC",
          type: "success",
        });
      setReporting(false);
      onReceived();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(() => confirm(shortages));
    } finally {
      setSaving(false);
    }
  }

  const receiveActions = (
    <>
      <Button
        size="lg"
        disabled={saving || data.readOnly}
        onClick={() => confirm()}
        className="md:flex-1"
      >
        Konfirmasi sudah diterima
      </Button>
      <Button
        variant="outline"
        size="lg"
        onClick={() => setReporting(true)}
        disabled={saving || data.readOnly}
      >
        Ada yang kurang
      </Button>
    </>
  );

  return (
    <div className="flex flex-col gap-4 pb-36 md:grid md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] md:items-start md:gap-8 md:pb-0">
      <div className="flex flex-col gap-4 md:sticky md:top-10">
        <Brand data={data} />
        <h1 className="text-h2">Merch {data.subsectionName} siap diambil</h1>

        <section className="bg-foreground text-primary-foreground shadow-card-raised flex flex-col gap-1 rounded-2xl p-5">
          <p className="text-label opacity-80">Ambil dari PIC</p>
          <p className="text-h2">{data.picName}</p>
          {when && <p className="text-body-sm opacity-80">{when}</p>}
          {data.picWhatsapp && (
            <Button
              variant="outline"
              size="lg"
              nativeButton={false}
              render={
                <a
                  href={waLink(
                    data.picWhatsapp,
                    `Halo ${data.picName}, saya HR ${data.subsectionName} untuk ${data.poTitle}.`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                />
              }
              className="text-foreground mt-3 rounded-full border-transparent"
            >
              Chat {firstName(data.picName)} di WhatsApp
            </Button>
          )}
        </section>
      </div>

      <div className="flex flex-col gap-4">
        <section className="bg-card shadow-card flex flex-col rounded-2xl border px-4">
          <div className="flex items-center justify-between border-b py-3.5">
            <h2 className="text-body font-extrabold">Yang kamu terima</h2>
            <span className="text-body-sm text-foreground-secondary font-bold">
              {data.packageCount} paket
            </span>
          </div>
          <ul className="divide-y">
            {data.products.map((p) => (
              <li key={p.id} className="flex justify-between py-3">
                <span className="text-body">{p.name}</span>
                <span className="text-h6">{p.qty}</span>
              </li>
            ))}
          </ul>
        </section>

        <Button
          variant="link"
          onClick={onMembers}
          className="text-body-sm self-start"
        >
          Lihat isi paket per anggota →
        </Button>

        {/* Desktop: tombol di bawah daftar barang, bukan bar menempel. */}
        <div className="hidden gap-2.5 md:flex">{receiveActions}</div>
      </div>

      <BottomBar className="flex-col">{receiveActions}</BottomBar>

      <ShortageSheet
        open={reporting}
        onOpenChange={setReporting}
        products={data.products}
        saving={saving}
        onSubmit={confirm}
      />
    </div>
  );
}

/**
 * "Ada yang kurang": jumlah kurang per barang + catatan.
 * Setelah dikirim, barang tetap dianggap diterima dan kekurangannya tampil di kartu bidang PIC.
 */
function ShortageSheet({
  open,
  onOpenChange,
  products,
  saving,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: HrSubsection["products"];
  saving: boolean;
  onSubmit: (shortages: Shortage[]) => void;
}) {
  const [missing, setMissing] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const total = Object.values(missing).reduce((a, b) => a + b, 0);
  const change = (name: string, qty: number, max: number) =>
    setMissing((all) => ({ ...all, [name]: Math.max(0, Math.min(max, qty)) }));

  function submit() {
    const shortages = products
      .filter((p) => missing[p.id])
      .map((p, i) => ({
        productName: p.name,
        productId: p.id,
        missingQty: missing[p.id],
        // Catatan disimpan sekali, di barang pertama yang kurang.
        ...(i === 0 && note.trim() ? { note: note.trim() } : {}),
      }));
    onSubmit(shortages);
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent>
        <div className="flex max-h-[85dvh] flex-col gap-4 overflow-y-auto px-4.5 pt-2 pb-6">
          <div className="flex flex-col gap-1">
            <DrawerTitle className="text-h5">Ada yang kurang?</DrawerTitle>
            <DrawerDescription>
              Isi jumlah barang yang kurang. PIC akan melihatnya di kartu
              bidangmu.
            </DrawerDescription>
          </div>
          <ul className="divide-y rounded-xl border px-3.5">
            {products.map((p) => {
              const qty = missing[p.id] ?? 0;
              return (
                <li key={p.name} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-bold">{p.name}</p>
                    <p className="text-label text-foreground-secondary">
                      Harusnya {p.qty}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Kurangi ${p.name}`}
                    disabled={!qty}
                    onClick={() => change(p.id, qty - 1, p.qty)}
                  >
                    <MinusIcon />
                  </Button>
                  <span
                    className={cn(
                      "text-h6 w-7 text-center tabular-nums",
                      qty && "text-destructive",
                    )}
                    aria-label={`${p.name} kurang ${qty}`}
                  >
                    {qty}
                  </span>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Tambah kekurangan ${p.name}`}
                    disabled={qty >= p.qty}
                    onClick={() => change(p.id, qty + 1, p.qty)}
                  >
                    <PlusIcon />
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="shortage-note">Catatan (opsional)</Label>
            <Input
              id="shortage-note"
              value={note}
              placeholder="Contoh: kaos L panjang kurang 1"
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <Button size="lg" disabled={!total || saving} onClick={submit}>
            Kirim laporan{total ? ` (${total} kurang)` : ""}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

type Filter = "all" | "unclaimed" | "claimed";

/** "Bagikan ke {bidang}". Centang di sini memakai data yang sama dengan halaman PIC. */
function ShareView({
  data,
  token,
  onReload,
}: {
  data: HrSubsection;
  token: string;
  onReload: () => void;
}) {
  const toggle = useClaimToggle(
    (orderId, claimed) => hrSetClaim(token, orderId, claimed),
    onReload,
  );
  const claims = data.readOnly ? { ...toggle, isBusy: () => true } : toggle;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [claimingAll, setClaimingAll] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const claimed = data.members.filter(claims.claimedOf);
  const unclaimed = data.members.length - claimed.length;
  const eligible = data.members.filter(
    (member) => member.claimable && !claims.claimedOf(member),
  );
  const q = search.trim().toLowerCase();
  const members = data.members.filter(
    (m) =>
      (!q || m.buyerName.toLowerCase().includes(q)) &&
      (filter === "all" || claims.claimedOf(m) === (filter === "claimed")),
  );
  const missing = data.shortageCount;

  async function claimAll() {
    setClaimingAll(true);
    try {
      await hrClaimAll(token);
      claims.markClaimed(eligible.map((m) => m.orderId));
      setConfirming(false);
      toast.add({
        title: `${eligible.length} anggota ${data.subsectionName} ditandai sudah diambil`,
        type: "success",
      });
      onReload();
    } catch (e) {
      setConfirming(false);
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(claimAll);
    } finally {
      setClaimingAll(false);
    }
  }

  const claimAllButton = (
    <Button
      size="lg"
      disabled={!eligible.length || claimingAll || data.readOnly}
      onClick={() => setConfirming(true)}
      className="w-full"
    >
      {unclaimed ? "Tandai sudah semua" : "Semua sudah diambil"}
    </Button>
  );

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "Semua", count: data.members.length },
    { key: "unclaimed", label: "Belum", count: unclaimed },
    { key: "claimed", label: "Sudah", count: claimed.length },
  ];

  return (
    <div className="flex flex-col gap-4 pb-24 md:grid md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] md:items-start md:gap-8 md:pb-0">
      <div className="flex flex-col gap-4 md:sticky md:top-10">
        <Brand data={data} />
        <div className="flex flex-col gap-2">
          <h1 className="text-h2">Bagikan ke {data.subsectionName}</h1>
          {missing ? (
            <Badge variant="destructive" className="self-start">
              Diterima · kurang {missing}
            </Badge>
          ) : (
            <Badge variant="info" className="self-start">
              <CheckIcon strokeWidth={3} />
              Diterima
            </Badge>
          )}
        </div>

        <section className="bg-card shadow-card flex flex-col gap-3 rounded-2xl border p-4.5">
          <div className="flex items-end justify-between">
            <span className="text-body-sm font-semibold">Sudah diambil</span>
            <span>
              <span className="text-h2">{claimed.length}</span>{" "}
              <span className="text-body-sm text-foreground-secondary font-bold">
                / {data.members.length}
              </span>
            </span>
          </div>
          <ProgressBar value={claimed.length} max={data.members.length} />
        </section>
        {/* Desktop: tombol di bawah ringkasan, bukan bar menempel. */}
        <div className="hidden md:flex">{claimAllButton}</div>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="relative md:flex-1">
            <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2" />
            <Input
              type="search"
              value={search}
              placeholder="Cari nama"
              aria-label="Cari nama"
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-full pl-10.5"
            />
          </div>

          <div className="flex gap-2">
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={cn(
                  "text-body-sm focus-visible:ring-ring h-10 rounded-full border px-4 font-bold outline-none focus-visible:ring-4",
                  filter === f.key
                    ? "bg-foreground text-primary-foreground border-foreground"
                    : "bg-card",
                )}
              >
                {f.label} {f.count}
              </button>
            ))}
          </div>
        </div>

        <section className="bg-card shadow-card rounded-2xl border px-4">
          {members.length ? (
            <MemberList
              key={`${filter}-${q}`}
              members={members}
              claims={claims}
            />
          ) : (
            <p className="text-body-sm text-foreground-secondary py-8 text-center">
              Tidak ada nama yang cocok.
            </p>
          )}
        </section>
      </div>

      <BottomBar>{claimAllButton}</BottomBar>
      {/* Sama dengan halaman PIC: dikonfirmasi dulu sebelum semua dicentang. */}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Tandai ${eligible.length} anggota ${data.subsectionName} sudah diambil?`}
        confirmLabel="Tandai"
        tone="default"
        pending={claimingAll}
        onConfirm={claimAll}
      />
    </div>
  );
}
