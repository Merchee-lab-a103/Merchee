"use client";

import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const SHORT_MONTHS = MONTHS.map((m) =>
  m === "Agustus" ? "Agu" : m.slice(0, 3),
);
const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const DEFAULT_TIME = "23:59";

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (y: number, m: number, d: number) =>
  `${y}-${pad(m + 1)}-${pad(d)}`;

/** "2026-11-20T23:59" → "20 Nov 2026, 23:59"; "2026-12-12" → "12 Des 2026". */
export function formatLocalValue(value: string) {
  const [date, time] = value.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const text = `${d} ${SHORT_MONTHS[m - 1]} ${y}`;
  return time ? `${text}, ${time}` : text;
}

/**
 * Pemilih tanggal (bisa dengan jam). Nilainya "YYYY-MM-DD" atau "YYYY-MM-DDTHH:mm" dalam WIB.
 * Desktop pakai popover, HP pakai bottom sheet.
 */
export function DateField({
  id,
  value,
  onChange,
  onClose,
  withTime = false,
  min,
  invalid = false,
  title,
  className,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Dipanggil saat pemilih ditutup, biasanya untuk menyimpan. */
  onClose?: () => void;
  withTime?: boolean;
  /** Tanggal paling awal yang bisa dipilih ("YYYY-MM-DD"). */
  min?: string;
  invalid?: boolean;
  /** Judul bottom sheet di HP. */
  title: string;
  className?: string;
}) {
  const desktop = useIsDesktop();
  const [open, setOpen] = useState(false);

  function setOpenAndNotify(next: boolean) {
    setOpen(next);
    if (!next) onClose?.();
  }

  const trigger = (
    <button
      id={id}
      type="button"
      data-invalid={invalid || undefined}
      // Di desktop dibuka Popover.Trigger; di HP buka bottom sheet sendiri.
      onClick={desktop ? undefined : () => setOpenAndNotify(true)}
      className={cn(
        "border-input bg-card text-body-lg focus-visible:border-primary focus-visible:ring-ring data-invalid:border-destructive flex h-12 w-full items-center justify-between gap-2 rounded-md border px-3.5 text-left font-semibold outline-none focus-visible:ring-4 data-invalid:border-2",
        className,
      )}
    >
      <span className="truncate">{value ? formatLocalValue(value) : ""}</span>
      <CalendarIcon className="text-muted-foreground size-4.5 shrink-0" />
    </button>
  );

  const picker = (
    <Picker
      value={value}
      withTime={withTime}
      min={min}
      onChange={onChange}
      onDone={() => setOpenAndNotify(false)}
    />
  );

  if (desktop)
    return (
      <Popover.Root open={open} onOpenChange={setOpenAndNotify}>
        <Popover.Trigger render={trigger} />
        <Popover.Portal>
          <Popover.Positioner sideOffset={6} align="start" className="z-50">
            <Popover.Popup className="bg-card shadow-card-raised w-80 rounded-lg border p-4 outline-none">
              {picker}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    );

  return (
    <>
      {trigger}
      <Drawer open={open} onOpenChange={setOpenAndNotify} showSwipeHandle>
        <DrawerContent>
          <div className="flex flex-col gap-4 px-5 pt-2 pb-6">
            <DrawerTitle className="text-h5">{title}</DrawerTitle>
            {picker}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

function Picker({
  value,
  withTime,
  min,
  onChange,
  onDone,
}: {
  value: string;
  withTime: boolean;
  min?: string;
  onChange: (value: string) => void;
  onDone: () => void;
}) {
  const [date, time = ""] = value.split("T");
  const today = new Date();
  const start = date
    ? date.split("-").map(Number)
    : [today.getFullYear(), today.getMonth() + 1];
  const [view, setView] = useState({ y: start[0], m: start[1] - 1 });

  const first = new Date(Date.UTC(view.y, view.m, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Senin = kolom pertama
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const todayKey = toKey(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );

  function shift(delta: number) {
    const m = view.m + delta;
    setView({ y: view.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 });
  }

  function pick(key: string) {
    if (!withTime) {
      onChange(key);
      onDone();
      return;
    }
    onChange(`${key}T${time || DEFAULT_TIME}`);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Bulan sebelumnya"
          onClick={() => shift(-1)}
        >
          <ChevronLeftIcon />
        </Button>
        <span className="text-body font-extrabold">
          {MONTHS[view.m]} {view.y}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Bulan berikutnya"
          onClick={() => shift(1)}
        >
          <ChevronRightIcon />
        </Button>
      </div>

      <div className="text-caption text-muted-foreground grid grid-cols-7 text-center font-bold">
        {WEEKDAYS.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const key = toKey(view.y, view.m, i + 1);
          const selected = key === date;
          const disabled = !!min && key < min;
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => pick(key)}
              className={cn(
                "text-body-sm mx-auto flex size-9 items-center justify-center rounded-full font-semibold outline-none",
                "hover:bg-accent focus-visible:ring-ring focus-visible:ring-4",
                key === todayKey &&
                  !selected &&
                  "text-accent-foreground font-extrabold",
                selected &&
                  "bg-primary text-primary-foreground hover:bg-primary font-extrabold",
                disabled &&
                  "text-muted-foreground/50 pointer-events-none line-through",
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      {withTime && (
        <div className="flex items-center gap-2.5 border-t pt-3">
          <ClockIcon className="text-muted-foreground size-4.5" />
          <Input
            type="time"
            aria-label="Jam"
            value={time}
            disabled={!date}
            onChange={(e) => date && onChange(`${date}T${e.target.value}`)}
            className="h-10 flex-1"
          />
          <Button size="sm" disabled={!date} onClick={onDone}>
            Selesai
          </Button>
        </div>
      )}
    </div>
  );
}
