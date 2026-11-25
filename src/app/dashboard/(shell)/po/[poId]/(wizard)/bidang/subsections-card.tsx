"use client";

import { useState } from "react";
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
import { checkWhatsapp } from "@/lib/po-rules";
import { toastSaveFailed } from "@/lib/toast-save-failed";

type Row = {
  key: number;
  id?: string;
  name: string;
  hrName: string;
  hrWhatsapp: string;
  editing: boolean;
  /** Kolom WhatsApp sudah ditinggalkan, jadi error boleh ditampilkan. */
  touched?: boolean;
};

// API bidang masih stub (tidak menyimpan), jadi daftar dipegang di state lokal.
export function SubsectionsCard() {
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
        <Rows poId={poId} initial={data} />
      )}
    </Card>
  );
}

function Rows({ poId, initial }: { poId: string; initial: Subsection[] }) {
  const [rows, setRows] = useState<Row[]>(() =>
    initial.map((s, key) => ({ key, ...s, editing: false })),
  );

  function patch(key: number, value: Partial<Row>) {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...value } : r)));
  }

  async function save(row: Row) {
    const body = {
      name: row.name.trim(),
      hrName: row.hrName.trim(),
      hrWhatsapp: row.hrWhatsapp.trim(),
    };
    if (!body.name || !body.hrName || !body.hrWhatsapp) return;
    if (checkWhatsapp(body.hrWhatsapp)) return;
    try {
      if (row.id) await updateSubsection(poId, row.id, body);
      else patch(row.key, { id: (await createSubsection(poId, body)).id });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toastSaveFailed(() => save(row));
    }
  }

  function add() {
    setRows((all) => [
      ...all,
      {
        key: Date.now(),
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
        >
          + Tambah bidang
        </Button>
      </div>

      <div className="bg-muted text-caption text-foreground-secondary hidden grid-cols-[9.5rem_1fr_10.5rem_5.5rem] gap-3 px-5.75 py-3 font-bold tracking-[0.06em] uppercase md:grid">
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
          const onBlur = () => save(row);
          const waError = checkWhatsapp(row.hrWhatsapp);
          const showError = row.touched && waError;
          const field = (
            key: "name" | "hrName" | "hrWhatsapp",
            label: string,
          ) => (
            <Input
              aria-label={label}
              placeholder={label}
              value={row[key]}
              inputMode={key === "hrWhatsapp" ? "tel" : undefined}
              onChange={(e) => patch(row.key, { [key]: e.target.value })}
              aria-invalid={key === "hrWhatsapp" && !!showError}
              onBlur={() => {
                if (key === "hrWhatsapp") patch(row.key, { touched: true });
                onBlur();
              }}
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
              <div className="hidden grid-cols-[9.5rem_1fr_10.5rem_5.5rem] items-center gap-3 md:grid">
                {row.id ? (
                  <span className="text-body font-extrabold">{row.name}</span>
                ) : (
                  field("name", "Bidang")
                )}
                {field("hrName", "HR pengambil")}
                {field("hrWhatsapp", "WhatsApp HR")}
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

      <div className="px-4 pt-1 pb-4 md:hidden">
        <Button variant="dashed" size="lg" className="w-full" onClick={add}>
          + Tambah bidang
        </Button>
      </div>
    </>
  );
}
