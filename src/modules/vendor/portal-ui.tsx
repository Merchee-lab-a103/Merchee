"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileRow } from "@/components/file-row";
import { Button } from "@/components/ui/button";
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
  async function submit(body: object, follow = false) {
    if (busy) return;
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
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, submit };
}
