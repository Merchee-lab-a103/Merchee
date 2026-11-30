"use client";

import { useRef, useState } from "react";

import { DateField } from "@/components/date-field";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { updateSchedule } from "@/lib/api/endpoints";
import { fromLocalInput, toLocalInput } from "@/lib/format";
import { nowLocal, scheduleErrors } from "@/lib/po-rules";
import { toastSaveFailed } from "@/lib/toast-save-failed";

import { usePo } from "../../po-context";

type Form = {
  order: string;
  sizeChange: string;
  distribution: string;
  location: string;
  picWhatsapp: string;
};

export function ScheduleCard() {
  const { po, reload } = usePo();
  const [form, setFormState] = useState<Form>(() => ({
    order: toLocalInput(po.schedule.orderDeadline),
    sizeChange: toLocalInput(po.schedule.sizeChangeDeadline),
    distribution: toLocalInput(po.schedule.distributionDate, false),
    location: po.schedule.distributionLocation ?? "",
    picWhatsapp: po.schedule.picWhatsapp ?? "",
  }));
  // onClose dipanggil tepat setelah onChange, jadi simpan pakai nilai terbaru di ref.
  const latest = useRef(form);
  const [now] = useState(nowLocal);
  const [serverError, setServerError] = useState<string | null>(null);
  const errors = scheduleErrors(form, now);
  const today = now.slice(0, 10);

  function setForm(patch: Partial<Form>) {
    latest.current = { ...latest.current, ...patch };
    setFormState(latest.current);
  }

  // API minta dua batas waktu dikirim sekaligus.
  async function save() {
    const next = latest.current;
    if (!next.order || !next.sizeChange) return;
    if (Object.values(scheduleErrors(next, nowLocal())).some(Boolean)) return;
    try {
      await updateSchedule(po.id, {
        orderDeadline: fromLocalInput(next.order),
        sizeChangeDeadline: fromLocalInput(next.sizeChange),
        distributionDate: next.distribution
          ? fromLocalInput(next.distribution)
          : null,
        distributionLocation: next.location.trim() || null,
        picWhatsapp: next.picWhatsapp.trim() || null,
      });
      setServerError(null);
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      // 400 = ditolak validasi server; tampilkan pesannya apa adanya.
      if (e instanceof ApiError && e.status === 400) setServerError(e.message);
      else toastSaveFailed(save);
    }
  }

  // Paling cepat hari ini, atau batas waktu terakhir kalau lebih lambat.
  const distributionMin = [today, form.order, form.sizeChange]
    .map((v) => v.slice(0, 10))
    .filter(Boolean)
    .sort()
    .at(-1);

  return (
    <Card className="gap-3.5 p-4 md:gap-4 md:p-5.75">
      <h2 className="text-h5 md:text-h4">Tanggal</h2>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pic-whatsapp">WhatsApp PIC untuk HR</Label>
        <Input
          id="pic-whatsapp"
          type="tel"
          value={form.picWhatsapp}
          onChange={(e) => setForm({ picWhatsapp: e.target.value })}
          onBlur={save}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="order-deadline" required>
          Batas pesan &amp; bayar
        </Label>
        <DateField
          id="order-deadline"
          title="Batas pesan & bayar"
          withTime
          min={today}
          value={form.order}
          invalid={errors.orderPast}
          onChange={(order) => setForm({ order })}
          onClose={save}
          className="md:text-h6 rounded-[14px]"
        />
        {errors.orderPast && (
          <FieldError>
            Batas pesan &amp; bayar tidak boleh sebelum waktu sekarang.
          </FieldError>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="size-deadline" required>
          Batas ganti ukuran
        </Label>
        <DateField
          id="size-deadline"
          title="Batas ganti ukuran"
          withTime
          min={today}
          value={form.sizeChange}
          invalid={
            errors.sizePast ||
            errors.sizeAfterOrder ||
            errors.sizeAfterDistribution
          }
          onChange={(sizeChange) => setForm({ sizeChange })}
          onClose={save}
          className="md:text-h6 rounded-[14px]"
        />
        {errors.sizePast && (
          <FieldError>
            Batas ganti ukuran tidak boleh sebelum waktu sekarang.
          </FieldError>
        )}
        {errors.sizeAfterOrder && (
          <FieldError>
            Batas ganti ukuran tidak boleh setelah batas pesan.
          </FieldError>
        )}
        {errors.sizeAfterDistribution && (
          <FieldError>
            Batas ganti ukuran tidak boleh setelah tanggal pembagian.
          </FieldError>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="distribution-date">Pembagian</Label>
          <DateField
            id="distribution-date"
            title="Pembagian"
            min={distributionMin}
            value={form.distribution}
            invalid={errors.distributionPast || errors.distributionTooEarly}
            onChange={(distribution) => setForm({ distribution })}
            onClose={save}
            className="md:text-h6 rounded-[14px]"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="distribution-location">Lokasi</Label>
          <Input
            id="distribution-location"
            value={form.location}
            onChange={(e) => setForm({ location: e.target.value })}
            onBlur={save}
            className="text-body-lg md:text-h6 h-12 rounded-[14px]"
          />
        </div>
        {errors.distributionPast && (
          <FieldError className="col-span-2">
            Tanggal pembagian tidak boleh sebelum hari ini.
          </FieldError>
        )}
        {errors.distributionTooEarly && (
          <FieldError className="col-span-2">
            Tanggal pembagian tidak boleh sebelum batas pesan &amp; bayar dan
            batas ganti ukuran.
          </FieldError>
        )}
      </div>
      {serverError && <FieldError>{serverError}</FieldError>}
    </Card>
  );
}
