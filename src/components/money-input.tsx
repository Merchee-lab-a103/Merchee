"use client";

import type { ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import { rupiah } from "@/lib/format";

/** Input Rupiah: tampil "Rp85.000", nilainya angka (null kalau kosong). */
export function MoneyInput({
  value,
  onValueChange,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: number | null;
  onValueChange: (value: number | null) => void;
}) {
  return (
    <Input
      inputMode="numeric"
      value={value === null ? "" : rupiah(value)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        onValueChange(digits ? Number(digits) : null);
      }}
      {...props}
    />
  );
}
