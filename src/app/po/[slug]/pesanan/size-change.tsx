"use client";

import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError, apiFetch } from "@/lib/api/client";
import { shortDateTime } from "@/lib/format";
import { useIsDesktop } from "@/lib/use-is-desktop";

import { VariantPicker, type PickerVariant } from "../variant-picker";

type SizeChangeItem = {
  id: string;
  name: string;
  packageName: string | null;
  quantity: number;
  variants: PickerVariant[];
  current: Record<string, string>;
};

export function SizeChange({
  orderId,
  deadline,
  revision,
  items,
}: {
  orderId: string;
  deadline: string;
  revision: string | null;
  items: SizeChangeItem[];
}) {
  const router = useRouter();
  const desktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const [expired, setExpired] = useState(false);
  const [itemId, setItemId] = useState(items[0].id);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const inFlight = useRef(false);
  const item = items.find(({ id }) => id === itemId) ?? items[0];

  useEffect(() => {
    const deadlineAt = Date.parse(deadline);
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const remaining = deadlineAt - Date.now();
      if (remaining <= 0) {
        setExpired(true);
        setOpen(false);
      } else {
        timer = setTimeout(schedule, Math.min(remaining, 2_147_483_647));
      }
    };
    timer = setTimeout(
      schedule,
      Math.min(Math.max(deadlineAt - Date.now(), 0), 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [deadline]);

  function selectItem(next: SizeChangeItem) {
    setItemId(next.id);
    setDraft(next.current);
    setError("");
  }

  function onOpenChange(next: boolean) {
    if (inFlight.current || expired || refreshing) return;
    if (next) {
      selectItem(items[0]);
      setNotice(undefined);
    }
    setOpen(next);
  }

  const ready = item.variants.every(({ typeName, options }) =>
    options.includes(draft[typeName]),
  );
  const changed = item.variants.some(
    ({ typeName }) => draft[typeName] !== item.current[typeName],
  );
  const canSubmit = ready && changed && !expired && !saving;
  const target = item.variants.map(({ typeName }) => draft[typeName]).join(" ");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(orderId)}/options`, {
        method: "PATCH",
        body: JSON.stringify({
          revision,
          items: [{ orderItemId: item.id, selectedOptions: draft }],
        }),
      });
      setOpen(false);
      setNotice({ message: "Ukuran pesanan berhasil diubah." });
      startRefresh(() => router.refresh());
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "OPTIONS_CHANGED") {
        setOpen(false);
        setNotice({ message: failure.message, error: true });
        startRefresh(() => router.refresh());
      } else {
        setError(
          failure instanceof ApiError && failure.status < 500
            ? failure.message
            : "Ukuran belum bisa disimpan. Coba lagi.",
        );
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const trigger = (
    <Button
      variant="outline"
      size="lg"
      className="border-primary text-primary w-full"
      disabled={refreshing}
    >
      Ganti ukuran
    </Button>
  );
  const title = `Ganti ukuran ${item.name}`;
  const description = (
    <>
      Bisa diganti sampai <strong>{shortDateTime(deadline)}</strong>. Harga
      tidak berubah.
    </>
  );
  const form = (
    <form className="flex min-h-0 flex-col" onSubmit={submit}>
      <div className="min-h-0 space-y-4 overflow-y-auto px-5 py-3 md:px-6">
        {items.length > 1 && (
          <div className="space-y-1">
            <label htmlFor="size-change-item" className="block font-extrabold">
              Barang
            </label>
            <Select
              items={items.map((line) => ({
                value: line.id,
                label: itemLabel(line),
              }))}
              value={item.id}
              disabled={saving}
              onValueChange={(id) => {
                const selected = items.find((line) => line.id === id);
                if (selected) selectItem(selected);
              }}
            >
              <SelectTrigger
                id="size-change-item"
                size="sm"
                className="text-body w-full min-w-0"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {items.map((line) => (
                  <SelectItem key={line.id} value={line.id}>
                    {itemLabel(line)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {item.quantity > 1 && (
          <p className="text-foreground-secondary">
            Perubahan berlaku untuk {item.quantity} unit di baris ini.
          </p>
        )}
        <fieldset disabled={saving} className="min-w-0 space-y-4">
          <legend className="sr-only">Pilihan varian</legend>
          <VariantPicker
            product={item}
            group={`size-${item.id}`}
            selected={draft}
            original={item.current}
            onChange={(name, value) =>
              setDraft((previous) => ({ ...previous, [name]: value }))
            }
          />
        </fieldset>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-stretch gap-2.5 px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:grid-cols-[auto_minmax(0,1fr)] md:px-6">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={saving}
          onClick={() => onOpenChange(false)}
        >
          Batal
        </Button>
        <Button
          type="submit"
          size="lg"
          className="h-auto min-h-13 py-2 whitespace-normal"
          disabled={!canSubmit}
        >
          {saving
            ? "Menyimpan…"
            : ready && changed
              ? `Ganti jadi ${target}`
              : "Simpan perubahan"}
        </Button>
      </div>
    </form>
  );

  if (expired && !notice) return null;

  return (
    <div className="space-y-2">
      {!expired && (
        <>
          {desktop ? (
            <Dialog open={open} onOpenChange={onOpenChange}>
              <DialogTrigger render={trigger} />
              <DialogContent
                showCloseButton={false}
                className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-130"
              >
                <div className="shrink-0 space-y-1 px-6 pt-6">
                  <DialogTitle>{title}</DialogTitle>
                  <DialogDescription>{description}</DialogDescription>
                </div>
                {form}
              </DialogContent>
            </Dialog>
          ) : (
            <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
              <DrawerTrigger render={trigger} />
              <DrawerContent>
                <DrawerHeader className="pt-2">
                  <DrawerTitle>{title}</DrawerTitle>
                  <DrawerDescription className="text-body-sm text-pretty">
                    {description}
                  </DrawerDescription>
                </DrawerHeader>
                {form}
              </DrawerContent>
            </Drawer>
          )}
          <p className="text-caption text-foreground-secondary text-center">
            Sampai {shortDateTime(deadline)}
          </p>
        </>
      )}
      {notice && (
        <p
          role={notice.error ? "alert" : "status"}
          className={
            notice.error ? "text-destructive" : "text-foreground-secondary"
          }
        >
          {notice.message}
        </p>
      )}
    </div>
  );
}

/** "Kaos · Paket Staff · L": nama barang, paketnya, lalu pilihan sekarang. */
function itemLabel(line: SizeChangeItem) {
  return [
    line.name,
    line.packageName ?? "Beli satuan",
    ...Object.values(line.current),
  ].join(" · ");
}
