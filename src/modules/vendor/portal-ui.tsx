"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileRow } from "@/components/file-row";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function VendorHeading({
  title,
  back,
  children,
  actions,
}: {
  title: string;
  back?: {
    href: string;
    label: string;
    context?: string;
    desktopOnly?: boolean;
  };
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex min-w-0 flex-col gap-2 md:flex-row md:items-end md:justify-between md:gap-4">
      <div className="grid min-w-0 gap-2">
        {back && (
          <div
            className={cn(
              "text-primary md:text-foreground-secondary text-label",
              back.desktopOnly && "hidden md:block",
            )}
          >
            <Link
              href={back.href}
              className="font-bold hover:underline md:font-semibold"
            >
              <span className="md:hidden" aria-hidden="true">
                ←{" "}
              </span>
              {back.label}
            </Link>
            {back.context && (
              <span className="hidden md:inline"> / {back.context}</span>
            )}
          </div>
        )}
        <h1 className="text-h4 md:text-h1 font-extrabold break-words">
          {title}
        </h1>
        {children}
      </div>
      {actions}
    </header>
  );
}

export type DesignFile = { name: string; href: string };

export function DesignFiles({
  files,
  action = "Unduh",
  previews = false,
}: {
  files: DesignFile[];
  action?: string;
  previews?: boolean;
}) {
  if (!files.length) return null;
  return (
    <div className="grid min-w-0 gap-2">
      {previews && (
        <div
          className="hidden min-w-0 grid-cols-2 gap-2.5 md:grid"
          aria-hidden="true"
        >
          <div className="from-ring to-muted aspect-3/2 rounded-md bg-linear-to-br" />
          <div className="from-ring/70 to-muted aspect-3/2 rounded-md bg-linear-to-br" />
        </div>
      )}
      {files.map((file) => (
        <div key={file.href} className="min-w-0">
          <div className={cn(previews && "md:hidden")}>
            <FileRow
              name={file.name}
              size={null}
              actions={
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={
                    <a href={file.href} aria-label={`${action} ${file.name}`} />
                  }
                >
                  {action}
                </Button>
              }
            />
          </div>
          {previews && (
            <a
              href={file.href}
              className="text-primary text-body-sm hidden font-semibold break-all hover:underline md:inline"
            >
              {file.name}
            </a>
          )}
        </div>
      ))}
    </div>
  );
}

export function useVendorMutation(path: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  /** true kalau tersimpan, supaya dialog bisa ditutup hanya saat berhasil. */
  async function submit(body: object, follow = false) {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/vendor/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error?.message || "Gagal menyimpan.");
      setMessage("Tersimpan.");
      if (follow && result.data.destination)
        router.replace(result.data.destination);
      router.refresh();
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal menyimpan.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, submit };
}

/** Tolak / "belum masuk" wajib pakai alasan; alasannya tampil ke PIC. */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  placeholder,
  confirm,
  busy,
  message,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  placeholder: string;
  confirm: string;
  busy: boolean;
  message: string;
  onConfirm: (reason: string) => Promise<boolean>;
}) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  function close(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setMissing(false);
      setFailed(false);
    }
  }
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = reason.trim();
    if (!text) return setMissing(true);
    const saved = await onConfirm(text);
    setFailed(!saved);
    if (saved) {
      setReason("");
      close(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && close(next)}>
      <DialogContent className="gap-4 sm:max-w-108">
        <div className="flex flex-col gap-2 pr-10">
          <DialogTitle className="text-h5">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </div>
        <form onSubmit={send} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vendor-reason">Alasan</Label>
            <Textarea
              id="vendor-reason"
              value={reason}
              maxLength={300}
              placeholder={placeholder}
              aria-invalid={missing || undefined}
              onChange={(e) => {
                setReason(e.target.value);
                setMissing(false);
              }}
            />
            {missing && <FieldError>Isi alasannya dulu.</FieldError>}
            {failed && message && <FieldError>{message}</FieldError>}
          </div>
          <div className="flex gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => close(false)}
              className="flex-1"
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={busy}
              className="flex-1"
            >
              {busy ? "Mengirim…" : confirm}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
