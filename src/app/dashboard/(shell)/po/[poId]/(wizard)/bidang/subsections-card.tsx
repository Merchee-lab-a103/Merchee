"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { MessageCircleIcon } from "lucide-react";

import { LoadError } from "@/components/load-failed";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import {
  createSubsection,
  listSubsections,
  updateSubsection,
} from "@/lib/api/endpoints";
import type { Subsection } from "@/lib/api/types";
import { useApi } from "@/lib/api/use-api";
import { waLink } from "@/lib/format";
import { checkWhatsapp, subsectionFields } from "@/lib/po-rules";
import { toastSaveFailed } from "@/lib/toast-save-failed";
import { cn } from "@/lib/utils";

type Row = {
  key: string;
  id?: string;
  name: string;
  hrName: string;
  hrWhatsapp: string;
  editing: boolean;
  dirty?: boolean;
  touched?: boolean;
};

/**
 * `allowEditSaved` = bidang tersimpan boleh diubah (draf).
 * `readOnly` = tidak bisa menambah bidang (PO sudah ditutup).
 */
export function SubsectionsCard({
  allowEditSaved = true,
  readOnly = false,
}: {
  allowEditSaved?: boolean;
  readOnly?: boolean;
}) {
  const { poId } = useParams<{ poId: string }>();
  const { data, error, reload } = useApi(`subsections:${poId}`, () =>
    listSubsections(poId),
  );

  return (
    <Card className="gap-0 py-0 md:flex-1">
      {error ? (
        <LoadError error={error} title="PO gagal dimuat" onRetry={reload} />
      ) : !data ? (
        <div className="flex flex-col gap-3 p-5">
          <Skeleton className="h-6 w-24" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : (
        <Rows
          poId={poId}
          initial={data}
          allowEditSaved={allowEditSaved && !readOnly}
          readOnly={readOnly}
        />
      )}
    </Card>
  );
}

function Rows({
  poId,
  initial,
  allowEditSaved,
  readOnly,
}: {
  poId: string;
  initial: Subsection[];
  allowEditSaved: boolean;
  readOnly: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    initial.map((s) => ({ key: s.id, ...s, editing: false })),
  );

  const [saving, setSaving] = useState(false);
  // "Coba lagi" di toast harus memakai baris terbaru, bukan isi saat toast dibuat.
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  });

  function patch(key: string, value: Partial<Row>) {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...value } : r)));
  }

  const pending = unsaved(rows);
  const ready = pending.length > 0 && pending.every((r) => subsectionFields(r));

  // Satu tombol untuk semua: baris baru dibuat, baris yang diubah diperbarui.
  // Disimpan berurutan supaya urutan bidang sama dengan di layar.
  async function saveAll() {
    const todo = unsaved(latest.current);
    if (saving || !todo.length || !todo.every((r) => subsectionFields(r)))
      return;
    setSaving(true);
    try {
      for (const row of todo) {
        const body = subsectionFields(row)!;
        const stored = row.id
          ? await updateSubsection(poId, row.id, body)
          : await createSubsection(poId, body);
        patch(row.key, { ...stored, editing: false, dirty: false });
      }
      // Baris baru yang dibiarkan kosong tidak ikut disimpan, jadi dibuang dari layar.
      setRows((all) =>
        all
          .filter((r) => !isBlank(r))
          .map((r) => (r.id ? { ...r, editing: false } : r)),
      );
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(saveAll);
    } finally {
      setSaving(false);
    }
  }

  function add() {
    setRows((all) => [
      ...all,
      {
        key: crypto.randomUUID(),
        name: "",
        hrName: "",
        hrWhatsapp: "",
        editing: true,
      },
    ]);
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 pt-4 pb-2 md:px-5.75 md:py-5">
        <h2 className="text-h5 md:text-h4">Bidang</h2>
        <Button
          variant="outline"
          size="md"
          className="hidden md:inline-flex"
          onClick={add}
          disabled={readOnly}
        >
          + Tambah bidang
        </Button>
      </div>

      <div className="bg-muted text-caption text-foreground-secondary hidden grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9.5rem_5.5rem] gap-3 px-5.75 py-3 font-bold tracking-[0.06em] whitespace-nowrap uppercase md:grid">
        <span>
          Bidang
          <RequiredMark />
        </span>
        <span>
          HR pengambil
          <RequiredMark />
        </span>
        <span>
          WhatsApp HR
          <RequiredMark />
        </span>
      </div>

      <ul className="divide-y px-4 md:px-0">
        {rows.map((row) => {
          const waError = checkWhatsapp(row.hrWhatsapp);
          const showError = row.touched && waError;
          const editable = !row.id || allowEditSaved;
          const field = (
            key: "name" | "hrName" | "hrWhatsapp",
            label: string,
          ) => (
            <Input
              aria-label={label}
              placeholder={label}
              value={row[key]}
              inputMode={key === "hrWhatsapp" ? "tel" : undefined}
              onChange={(e) =>
                patch(row.key, { [key]: e.target.value, dirty: true })
              }
              aria-invalid={key === "hrWhatsapp" && !!showError}
              onBlur={() => {
                if (key === "hrWhatsapp") patch(row.key, { touched: true });
              }}
              disabled={saving}
              className="text-body h-11"
            />
          );
          const chatClass =
            "text-accent-foreground max-md:bg-accent max-md:border-transparent";
          const chatLabel = (
            <>
              <MessageCircleIcon className="size-4 max-md:hidden" />
              Chat
            </>
          );
          // Nomor kosong/salah: tombol Chat nonaktif.
          const chat =
            row.hrWhatsapp.trim() && !waError ? (
              <Button
                variant="outline"
                size="md"
                nativeButton={false}
                render={
                  <a
                    href={waLink(row.hrWhatsapp)}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
                className={chatClass}
              >
                {chatLabel}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="md"
                disabled
                className={chatClass}
              >
                {chatLabel}
              </Button>
            );
          const error = showError && (
            <FieldError className="md:col-start-3 md:col-end-5">
              {waError}
            </FieldError>
          );
          return (
            <li key={row.key} className="py-2.5 md:px-5.75 md:py-2.5">
              {/* Desktop: tabel dengan input */}
              <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9.5rem_5.5rem] items-center gap-3 md:grid">
                {row.id ? (
                  <span className="text-body font-extrabold">{row.name}</span>
                ) : (
                  field("name", "Bidang")
                )}
                {editable ? (
                  field("hrName", "HR pengambil")
                ) : (
                  <span>{row.hrName}</span>
                )}
                {editable ? (
                  field("hrWhatsapp", "WhatsApp HR")
                ) : (
                  <span>{row.hrWhatsapp}</span>
                )}
                {chat}
                {error}
              </div>
              {/* Mobile: kartu, ketuk untuk mengubah */}
              <div className="md:hidden">
                {row.editing ? (
                  <div className="flex flex-col gap-2">
                    {field("name", "Bidang")}
                    {field("hrName", "HR pengambil")}
                    {field("hrWhatsapp", "WhatsApp HR")}
                    {error}
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      disabled={!editable}
                      onClick={() => patch(row.key, { editing: true })}
                    >
                      <span className="text-body block font-extrabold">
                        {row.name}
                      </span>
                      <span className="text-label text-muted-foreground block">
                        HR {row.hrName} · {row.hrWhatsapp}
                      </span>
                    </button>
                    {chat}
                  </div>
                )}
                {!row.editing && error}
              </div>
            </li>
          );
        })}
      </ul>

      <div
        className={cn(
          "flex flex-col gap-2.5 px-4 pt-1 pb-4 md:flex-row md:justify-end md:border-t md:px-5.75 md:py-4",
          !pending.length && "md:hidden",
        )}
      >
        <Button
          variant="dashed"
          size="lg"
          className="w-full md:hidden"
          onClick={add}
          disabled={readOnly}
        >
          + Tambah bidang
        </Button>
        {pending.length > 0 && (
          <Button
            type="button"
            size="lg"
            disabled={saving || !ready}
            onClick={saveAll}
            className="w-full md:h-11 md:w-auto"
          >
            {saving ? "Menyimpan…" : "Simpan bidang"}
          </Button>
        )}
      </div>
    </>
  );
}

/** Baris baru yang belum diisi sama sekali. */
const isBlank = (r: Row) =>
  !r.id && !r.name.trim() && !r.hrName.trim() && !r.hrWhatsapp.trim();

/** Baris yang perlu disimpan. Baris baru yang masih kosong semua diabaikan. */
function unsaved(rows: Row[]) {
  return rows.filter((r) => (r.id ? r.dirty : !isBlank(r)));
}
