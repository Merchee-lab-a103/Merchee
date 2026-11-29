"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { BottomBar } from "@/components/bottom-bar";
import { NoAccess } from "@/components/no-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { createPo, getPo } from "@/lib/api/endpoints";
import { useApi } from "@/lib/api/use-api";
import { useMe } from "@/lib/api/use-me";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

// API baru mendukung "Staff / anggota"; "Umum" tampil tapi belum bisa dipilih.
const targets = [
  { label: "Staff / anggota", hint: "Dibagi per bidang lewat HR", ready: true },
  { label: "Umum", hint: "Tanpa bidang, ambil sendiri", ready: false },
];

const inputClass = "h-13.5 rounded-[14px] px-4 text-[17px] font-bold";

export function NewPoForm() {
  const router = useRouter();
  const { data: me } = useMe();
  // `?dari={poId}` = "Buat PO baru dari yang ini": isian awal dari PO itu.
  // SEMENTARA: endpoint duplicate masih stub (tidak menyimpan), jadi PO dibuat biasa dan
  // isinya belum ikut tersalin. Begitu asli, ganti createPo jadi duplicatePo(sourceId, body).
  const sourceId = useSearchParams().get("dari");
  const { data: source } = useApi(sourceId && `po:${sourceId}`, () =>
    getPo(sourceId!),
  );
  const myOrg = source?.organization ?? me?.organizations[0];
  // null = belum diketik, jadi pakai isian awal.
  const [orgInput, setOrgInput] = useState<string | null>(null);
  const [titleInput, setTitleInput] = useState<string | null>(null);
  const title = titleInput ?? source?.title ?? "";
  const [saving, setSaving] = useState(false);
  const [forbidden, setForbidden] = useState(false);

  const org = (orgInput ?? myOrg?.name ?? "").trim();
  const ready = org.length > 0 && title.trim().length > 0;

  async function submit() {
    if (!ready || saving) return;
    setSaving(true);
    const existing = me?.organizations.find((o) => o.name === org);
    try {
      const body = {
        title: title.trim(),
        targetType: "STAFF" as const,
        ...(existing
          ? { organizationId: existing.id }
          : { organizationName: org }),
      };
      const po = await createPo(body);
      router.push(`/dashboard/po/${po.id}/barang`);
      // Halaman ini tidak di-unmount (cacheComponents), jadi kosongkan form untuk kunjungan berikutnya.
      setSaving(false);
      setTitleInput(null);
      setOrgInput(null);
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && e.status === 401) return;
      if (e instanceof ApiError && e.status === 403) setForbidden(true);
      else toastSaveFailed(submit);
    }
  }

  if (forbidden)
    return (
      <div className="bg-background fixed inset-0 z-50 overflow-y-auto">
        <NoAccess />
      </div>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-1 flex-col md:flex-none"
    >
      <div className="md:bg-card md:shadow-form flex flex-col gap-4 px-4 pt-4.5 pb-28 md:w-150 md:gap-5.5 md:rounded-[28px] md:border md:px-10.25 md:py-11.25">
        <h1 className="text-h1-mobile md:text-h1">Buat PO baru</h1>
        {sourceId && (
          <p className="bg-warning-tint text-warning text-body-sm rounded-lg px-3.5 py-3">
            <b>Fitur salin PO masih menunggu.</b> Nama dan organisasi diisi dari{" "}
            {source ? <b>{source.title}</b> : "PO sebelumnya"}, tapi barang,
            paket, bidang, dan metode pembayarannya belum ikut tersalin. Isi
            ulang setelah PO dibuat.
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="org" required>
            Nama kepanitiaan atau organisasi
          </Label>
          <Input
            id="org"
            value={orgInput ?? myOrg?.name ?? ""}
            onChange={(e) => setOrgInput(e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="title" required>
            Nama PO
          </Label>
          <Input
            id="title"
            value={title}
            onChange={(e) => setTitleInput(e.target.value)}
            className={inputClass}
          />
        </div>

        <div
          role="radiogroup"
          aria-labelledby="target"
          className="flex flex-col gap-2.5"
        >
          <p
            id="target"
            className="text-label text-foreground-secondary font-semibold"
          >
            Untuk siapa?
          </p>
          <div className="flex flex-col gap-2.5 md:flex-row">
            {targets.map((t, i) => {
              const checked = i === 0;
              return (
                <button
                  key={t.label}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={!t.ready}
                  className={cn(
                    "flex flex-1 items-center gap-3 rounded-lg border px-4.25 py-4 text-left md:flex-col md:items-start md:gap-0.5",
                    checked
                      ? "border-primary bg-muted border-2 px-4 md:px-4.5"
                      : "border-input bg-card",
                    !t.ready && "cursor-not-allowed opacity-60",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-5.5 shrink-0 items-center justify-center rounded-full border-2 md:hidden",
                      checked ? "border-primary" : "border-input",
                    )}
                  >
                    {checked && (
                      <span className="bg-primary size-2.5 rounded-full" />
                    )}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-body font-extrabold">{t.label}</span>
                    <span className="text-label text-foreground-secondary">
                      {t.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <BottomBar className="md:static md:flex md:border-0 md:bg-transparent md:p-0">
          <Button
            type="submit"
            size="lg"
            disabled={!ready || saving}
            className="w-full md:h-14"
          >
            Lanjut atur barang →
          </Button>
        </BottomBar>
      </div>
    </form>
  );
}
