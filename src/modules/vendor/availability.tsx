"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  displayDate,
  jakartaDay,
  rupiah,
  type Item,
  type ProductRule,
} from "./model";
import { useVendorMutation, VendorHeading } from "./portal-ui";
import { card, mobileActions } from "./styles";

type CapacityOrder = {
  startDate: string;
  dueDate: string;
  shippedAt: Date | null;
  items: unknown;
};
const monthFormat = new Intl.DateTimeFormat("id-ID", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const weekdays = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const loads = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5 text-white",
];
const closedClass = "bg-[#eceff5] text-muted-foreground";

/** Semua tanggal dari `a` sampai `b` (urutan bebas), format YYYY-MM-DD. */
function datesBetween(a: string, b: string) {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const result: string[] = [];
  const day = new Date(from + "T00:00:00Z");
  // Batas satu tahun supaya rentang tidak sengaja terlalu panjang.
  while (dateKey(day) <= to && result.length < 366) {
    result.push(dateKey(day));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return result;
}
const emptyRule: ProductRule = {
  name: "",
  enabled: true,
  minimum: 1,
  price: 0,
  days: 1,
};

function MonthCalendar({
  month,
  capacity,
  selected,
  dates,
  load,
  onSelect,
  onDragOver,
  navigation,
}: {
  month: Date;
  capacity: number;
  selected: string[];
  dates: string[];
  load: (date: string) => number;
  /** `extend`: perpanjang rentang dari tanggal awal (Shift), bukan mulai baru. */
  onSelect: (date: string, extend: boolean, drag: boolean) => void;
  onDragOver: (date: string) => void;
  navigation?: React.ReactNode;
}) {
  const year = month.getUTCFullYear();
  const monthIndex = month.getUTCMonth();
  const firstDay = (month.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return (
    <section aria-label={monthFormat.format(month)} className="min-w-0">
      <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 md:block">
        {navigation}
        <h3 className="text-body-sm col-start-2 row-start-1 text-center font-extrabold md:text-left">
          {monthFormat.format(month)}
        </h3>
      </div>
      <div
        className="grid touch-pan-y grid-cols-7 gap-1 select-none"
        onPointerMove={(event) => {
          // Saat menyentuh, pointer tertahan di tombol pertama, jadi cari tanggal
          // di bawah jari/mouse dari posisinya.
          const target = document
            .elementFromPoint(event.clientX, event.clientY)
            ?.closest<HTMLElement>("[data-date]");
          if (target?.dataset.date) onDragOver(target.dataset.date);
        }}
      >
        {weekdays.map((label) => (
          <span
            key={label}
            className="text-muted-foreground py-2 text-center text-[11px] font-bold md:text-left"
          >
            {label}
          </span>
        ))}
        {Array.from({ length: firstDay }, (_, index) => (
          <span key={index} />
        ))}
        {Array.from({ length: days }, (_, index) => {
          const date = dateKey(new Date(Date.UTC(year, monthIndex, index + 1)));
          const used = load(date);
          const closed = dates.includes(date);
          const level = Math.min(
            4,
            Math.ceil((used / Math.max(capacity, 1)) * 4),
          );
          const summary = `${displayDate(date)} · ${used} pcs dikerjakan · sisa ${closed ? 0 : Math.max(0, capacity - used)}${closed ? " · Ditutup" : ""}`;
          return (
            <button
              key={date}
              type="button"
              title={summary}
              aria-label={summary}
              data-date={date}
              aria-pressed={selected.includes(date)}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                onSelect(date, event.shiftKey, true);
              }}
              onClick={(event) => {
                // Klik dari keyboard (Enter/Spasi); klik mouse sudah ditangani pointerdown.
                if (event.detail === 0) onSelect(date, event.shiftKey, false);
              }}
              className={cn(
                "text-body-sm aria-pressed:ring-primary focus-visible:ring-foreground flex h-10 min-w-0 items-center justify-center rounded-sm font-bold focus-visible:ring-2 aria-pressed:ring-2 md:h-12 md:items-start md:justify-start md:p-2",
                closed ? closedClass : loads[level],
              )}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function RuleEditor({
  index,
  value,
  onClose,
  onSave,
  onRemove,
}: {
  index: number;
  value: ProductRule;
  onClose: () => void;
  onSave: (value: ProductRule) => void;
  onRemove: () => void;
}) {
  const [rule, setRule] = useState(value);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rule.name.trim()) return;
    onSave({ ...rule, name: rule.name.trim() });
  }
  const label = "text-label text-foreground-secondary grid gap-1";
  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={index < 0 ? "Tambah barang" : "Ubah aturan barang"}
    >
      <form className="grid gap-3.5" onSubmit={submit}>
        <label className={label}>
          Barang
          <Input
            required
            maxLength={120}
            value={rule.name}
            onChange={(e) => setRule({ ...rule, name: e.target.value })}
          />
        </label>
        <label className={label}>
          Minimal order (pcs)
          <Input
            required
            min={1}
            type="number"
            value={rule.minimum || ""}
            onChange={(e) => setRule({ ...rule, minimum: +e.target.value })}
          />
        </label>
        <label className={label}>
          Harga mulai (Rp)
          <Input
            required
            min={1}
            type="number"
            value={rule.price || ""}
            onChange={(e) => setRule({ ...rule, price: +e.target.value })}
          />
        </label>
        <label className={label}>
          Lama produksi (hari)
          <Input
            required
            min={1}
            max={365}
            type="number"
            value={rule.days || ""}
            onChange={(e) => setRule({ ...rule, days: +e.target.value })}
          />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          {index >= 0 && (
            <Button
              type="button"
              variant="destructive"
              className="mr-auto"
              onClick={onRemove}
            >
              Hapus barang
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit">Terapkan</Button>
        </div>
      </form>
    </ResponsiveSheet>
  );
}

export function Availability({
  capacity,
  closedDates,
  products,
  orders,
}: {
  capacity: number;
  closedDates: string[];
  products: ProductRule[];
  orders: CapacityOrder[];
}) {
  const { submit, busy, message } = useVendorMutation("ketersediaan");
  const [limit, setLimit] = useState(capacity);
  const [dates, setDates] = useState(closedDates);
  const [rules, setRules] = useState(products);
  // Rentang tanggal terpilih: dari `anchor` sampai `focus`.
  const [anchor, setAnchor] = useState(jakartaDay());
  const [focus, setFocus] = useState(jakartaDay());
  const [dragging, setDragging] = useState(false);
  const selected = datesBetween(anchor, focus);
  const [first] = selected;
  const last = selected[selected.length - 1];
  const [month, setMonth] = useState(
    () => new Date(jakartaDay().slice(0, 7) + "-01T00:00:00Z"),
  );
  const [editing, setEditing] = useState<number | null>(null);
  const after = (offset: number) =>
    new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, 1));
  const ranges = orders.map((order) => ({
    start: order.startDate,
    end: order.shippedAt ? jakartaDay(order.shippedAt) : order.dueDate,
    count: (order.items as Item[]).reduce((sum, item) => sum + item.qty, 0),
  }));
  const load = (date: string) =>
    ranges.reduce(
      (sum, period) =>
        date >= period.start && date <= period.end ? sum + period.count : sum,
      0,
    );
  // "Buka" kalau semua tanggal terpilih sudah tutup; selain itu "Tutup" semuanya.
  const closed = selected.every((date) => dates.includes(date));
  const toggleLabel = `${closed ? "Buka" : "Tutup"} ${selected.length > 1 ? `${selected.length} tanggal` : "tanggal"}`;

  // Selesai menggeser di mana pun mouse/jari dilepas.
  useEffect(() => {
    if (!dragging) return;
    const stop = () => setDragging(false);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, [dragging]);

  function select(date: string, extend: boolean, drag: boolean) {
    if (!extend) setAnchor(date);
    setFocus(date);
    setDragging(drag);
  }
  function dragOver(date: string) {
    if (dragging) setFocus(date);
  }
  function shiftMonth(amount: number) {
    const start = dateKey(after(amount));
    setMonth(after(amount));
    setAnchor(start);
    setFocus(start);
  }
  function toggleDate() {
    setDates((current) =>
      closed
        ? current.filter((date) => !selected.includes(date))
        : [...new Set([...current, ...selected])],
    );
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit({ capacity: limit, closedDates: dates, products: rules });
  }
  const navigation = (mobile = false) => (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label="Bulan sebelumnya"
        onClick={() => shiftMonth(-1)}
        className={
          mobile
            ? "col-start-1 row-start-1 rounded-sm md:hidden"
            : "hidden md:inline-flex"
        }
      >
        <ChevronLeftIcon />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label="Bulan berikutnya"
        onClick={() => shiftMonth(1)}
        className={
          mobile
            ? "col-start-3 row-start-1 justify-self-end rounded-sm md:hidden"
            : "hidden md:inline-flex"
        }
      >
        <ChevronRightIcon />
      </Button>
    </>
  );
  const capacityInput = (
    <label className="text-body-sm flex min-w-0 items-center gap-2">
      <span className="mr-auto font-bold md:font-semibold">
        Sanggup sekaligus
      </span>
      <Input
        className="h-10 w-23 shrink-0 text-center"
        required
        type="number"
        min={1}
        max={2147483647}
        value={limit || ""}
        onChange={(e) => setLimit(+e.target.value)}
      />
      <span className="text-muted-foreground">pcs</span>
    </label>
  );
  const dateInfo = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" className="text-muted-foreground text-label">
        {selected.length > 1 ? (
          <>
            <strong className="text-foreground text-body-sm block">
              {displayDate(first)} – {displayDate(last)}
            </strong>
            {selected.length} tanggal dipilih
            {dates.some((date) => selected.includes(date)) &&
              ` · ${selected.filter((date) => dates.includes(date)).length} ditutup`}
          </>
        ) : (
          <>
            <strong className="text-foreground text-body-sm block">
              {displayDate(first)}
            </strong>
            {load(first)} pcs dikerjakan · sisa{" "}
            {closed ? 0 : Math.max(0, limit - load(first))}
            {closed && " · Ditutup"}
          </>
        )}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={toggleDate}
        className="md:hidden"
      >
        {toggleLabel}
      </Button>
    </div>
  );
  const add = (
    <Button
      type="button"
      variant="dashed"
      size="sm"
      onClick={() => setEditing(-1)}
      disabled={rules.length >= 100}
    >
      <PlusIcon /> Tambah barang
    </Button>
  );
  return (
    <>
      <form className="grid min-w-0 gap-3.5 md:gap-5.5" onSubmit={save}>
        <VendorHeading
          title="Ketersediaan"
          actions={
            <div className={mobileActions}>
              <Button type="submit" disabled={busy}>
                Simpan
              </Button>
            </div>
          }
        >
          <p className="text-foreground-secondary text-label hidden md:block">
            Atur kapasitas dan jenis barang yang bisa kamu kerjakan.
          </p>
        </VendorHeading>
        <div className="relative grid min-w-0 gap-3.5">
          <section className={`${card} grid gap-3.5 md:gap-5`}>
            <div className="hidden flex-wrap items-center gap-2 md:flex">
              <h2 className="text-h5 mr-1">Kalender produksi</h2>
              {navigation()}
            </div>
            <div className="grid min-w-0 gap-5 md:grid-cols-2 md:gap-8">
              <MonthCalendar
                month={month}
                capacity={limit}
                dates={dates}
                selected={selected}
                load={load}
                onSelect={select}
                onDragOver={dragOver}
                navigation={navigation(true)}
              />
              <div className="hidden min-w-0 md:block">
                <MonthCalendar
                  month={after(1)}
                  capacity={limit}
                  dates={dates}
                  selected={selected}
                  load={load}
                  onSelect={select}
                  onDragOver={dragOver}
                />
              </div>
            </div>
            <div className="text-muted-foreground text-label flex flex-wrap items-center gap-1">
              <span className="mr-1">Kosong</span>
              {loads.map((color) => (
                <span
                  key={color}
                  className={cn("size-3.5 rounded-[4px]", color)}
                />
              ))}
              <span className="mx-1">Penuh</span>
              <span
                className={cn("ml-3 size-3.5 rounded-[4px]", closedClass)}
              />
              <span>Tutup</span>
            </div>
            <div className="border-t pt-3">{dateInfo}</div>
          </section>
          <div
            className={`${card} md:flex md:items-center md:justify-between md:gap-3 xl:absolute xl:top-6 xl:right-6 xl:border-0 xl:bg-transparent xl:p-0 xl:shadow-none`}
          >
            {capacityInput}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={toggleDate}
              className="hidden md:inline-flex"
            >
              {toggleLabel}
            </Button>
          </div>
        </div>
        <section className={cn(card, "overflow-hidden md:p-0")}>
          <div className="flex items-center justify-between gap-3 pb-2 md:px-6 md:py-5">
            <h2 className="text-h6 md:text-h5">Barang yang dibuat</h2>
            <div className="hidden md:block">{add}</div>
          </div>
          {rules.length === 0 ? (
            <p className="text-muted-foreground text-body-sm border-t py-3 md:px-6">
              Belum ada barang yang ditambahkan.
            </p>
          ) : (
            <table className="text-body-sm block w-full md:table">
              <thead className="text-muted-foreground bg-muted hidden text-[11px] tracking-wide uppercase md:table-header-group">
                <tr>
                  <th scope="col" className="px-6 py-2.5 text-left">
                    Terima
                  </th>
                  <th scope="col" className="py-2.5 text-left">
                    Barang
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right">
                    Min. order
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right">
                    Harga mulai
                  </th>
                  <th scope="col" className="px-6 py-2.5 text-right">
                    Lama produksi
                  </th>
                </tr>
              </thead>
              <tbody className="block md:table-row-group">
                {rules.map((rule, index) => (
                  <tr
                    key={index}
                    className="flex items-center justify-between gap-2 border-t py-2.5 md:table-row"
                  >
                    <td className="order-1 md:w-28 md:px-6 md:py-3.5">
                      <Switch
                        checked={rule.enabled}
                        aria-label={`Terima pesanan ${rule.name}`}
                        onCheckedChange={(enabled) =>
                          setRules((current) =>
                            current.map((row, position) =>
                              position === index ? { ...row, enabled } : row,
                            ),
                          )
                        }
                      />
                    </td>
                    <th scope="row" className="min-w-0 text-left md:py-3.5">
                      <button
                        type="button"
                        className={cn(
                          "block text-left font-extrabold hover:underline",
                          !rule.enabled && "text-muted-foreground",
                        )}
                        onClick={() => setEditing(index)}
                      >
                        {rule.name}
                      </button>
                      <span className="text-muted-foreground text-label block font-normal md:hidden">
                        Min. {rule.minimum} pcs · mulai {rupiah(rule.price)} ·{" "}
                        {rule.days} hari
                      </span>
                    </th>
                    <td className="hidden px-2 text-right md:table-cell">
                      {rule.minimum} pcs
                    </td>
                    <td className="hidden px-2 text-right font-bold md:table-cell">
                      {rupiah(rule.price)}
                    </td>
                    <td className="hidden px-6 text-right md:table-cell">
                      {rule.days} hari
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="mt-2.5 md:hidden">{add}</div>
        </section>
        <p role="status" className="text-body-sm empty:hidden">
          {message}
        </p>
      </form>
      {editing !== null && (
        <RuleEditor
          index={editing}
          value={editing < 0 ? emptyRule : rules[editing]}
          onClose={() => setEditing(null)}
          onSave={(rule) => {
            setRules((current) =>
              editing < 0
                ? [...current, rule]
                : current.map((item, index) =>
                    index === editing ? rule : item,
                  ),
            );
            setEditing(null);
          }}
          onRemove={() => {
            setRules((current) =>
              current.filter((_, index) => index !== editing),
            );
            setEditing(null);
          }}
        />
      )}
    </>
  );
}
