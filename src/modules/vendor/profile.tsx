"use client";

import type { FormEvent } from "react";
import type { PortalVendorProfile } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { providers } from "./model";
import { useVendorMutation } from "./portal-ui";
import { card, mobileActions } from "./styles";

export function ProfileForm({
  email,
  profile,
  token,
}: {
  email: string;
  profile: PortalVendorProfile | null;
  token?: string;
}) {
  const { submit, busy, message } = useVendorMutation("profil");
  const enrolling = !profile || !!token;
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(
      { ...Object.fromEntries(new FormData(event.currentTarget)), token },
      enrolling,
    );
  }

  const label = "text-foreground-secondary text-label grid gap-1.5";
  return (
    <form
      className="md:bg-card md:shadow-form grid min-w-0 gap-3.5 md:gap-0 md:rounded-2xl md:border md:p-9"
      onSubmit={save}
    >
      <section
        className={cn(card, "grid gap-3.5 md:border-0 md:p-0 md:shadow-none")}
      >
        <h2 className="text-h6 md:text-h3">Data usaha</h2>
        <p className="text-foreground-secondary text-label -mt-1 break-all">
          Masuk sebagai {email}
        </p>
        <label className={label}>
          Nama usaha
          <Input
            required
            maxLength={120}
            name="name"
            autoComplete="organization"
            defaultValue={profile?.name}
          />
        </label>
        <div className="grid gap-3.5 md:grid-cols-2 md:gap-3">
          <label className={label}>
            Kota
            <Input
              required
              maxLength={120}
              name="city"
              autoComplete="address-level2"
              defaultValue={profile?.city}
            />
          </label>
          <label className={label}>
            WhatsApp
            <Input
              required
              type="tel"
              maxLength={24}
              name="whatsapp"
              autoComplete="tel"
              defaultValue={profile?.whatsapp}
            />
          </label>
        </div>
      </section>
      <section
        className={cn(
          card,
          "grid gap-3.5 md:mt-4.5 md:rounded-none md:border-0 md:border-t md:p-0 md:pt-4.5 md:shadow-none",
        )}
      >
        <h2 className="text-h6 md:text-title">
          Rekening untuk menerima pembayaran
        </h2>
        <fieldset className="flex flex-wrap gap-1.5 md:gap-2">
          <legend className="sr-only">Bank atau e-wallet</legend>
          {providers.map((provider) => (
            <label key={provider} className="relative cursor-pointer">
              <input
                type="radio"
                name="provider"
                value={provider}
                required
                defaultChecked={profile?.provider === provider}
                className="peer sr-only"
              />
              <span className="border-input text-label peer-checked:bg-foreground peer-checked:text-card peer-checked:border-foreground peer-focus-visible:ring-ring block rounded-full border px-3 py-2.5 font-bold peer-focus-visible:ring-4 md:rounded-md md:px-3.5">
                {provider}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="grid gap-3.5 md:grid-cols-2 md:gap-3">
          <label className={label}>
            Nomor rekening
            <Input
              required
              inputMode="numeric"
              name="accountNumber"
              maxLength={120}
              defaultValue={profile?.accountNumber}
              placeholder="Contoh: 1234 567 890"
            />
          </label>
          <label className={label}>
            Atas nama
            <Input
              required
              name="accountName"
              maxLength={120}
              defaultValue={profile?.accountName}
              placeholder="Sesuai buku tabungan"
            />
          </label>
        </div>
      </section>
      <div
        className={cn(mobileActions, "md:mt-4.5 md:grid md:justify-stretch")}
      >
        <p role="status" className="text-label empty:hidden">
          {message}
        </p>
        <Button type="submit" disabled={busy} className="w-full">
          {enrolling ? "Daftar & lihat pesanan →" : "Simpan profil"}
        </Button>
      </div>
      {enrolling && (
        <p className="text-muted-foreground text-label text-center md:mt-4">
          Barang, harga, dan kapasitas bisa diisi nanti di menu Ketersediaan.
        </p>
      )}
    </form>
  );
}
