"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { signIn } from "@/lib/auth-client";
import { safeCallback } from "@/lib/auth-redirect";

const buttonClass = "h-[54px] w-full gap-3 text-body-lg sm:h-[58px]";

const googleMark = (
  <span
    aria-hidden="true"
    className="bg-card text-body-sm text-primary flex size-6.5 items-center justify-center rounded-full font-extrabold"
  >
    G
  </span>
);

export function GoogleSignInButton() {
  const searchParams = useSearchParams();
  const destination = safeCallback(searchParams.get("callbackUrl"));
  const [loading, setLoading] = useState(false);
  // ?error=... dikirim Better Auth kalau login di Google gagal/dibatalkan
  const [failed, setFailed] = useState(searchParams.has("error"));

  // Pesan cukup tampil sekali: hapus ?error dari URL supaya tidak muncul lagi saat refresh
  useEffect(() => {
    if (!searchParams.has("error")) return;
    const url = new URL(location.href);
    url.searchParams.delete("error");
    history.replaceState(null, "", url);
  }, [searchParams]);

  async function handleClick() {
    setLoading(true);
    setFailed(false);
    const next = encodeURIComponent(destination);
    const { error } = await signIn.social({
      provider: "google",
      callbackURL: `/login/lanjut?next=${next}`,
      errorCallbackURL: `/login?error=1&callbackUrl=${next}`,
    });
    // Kalau berhasil, browser sudah pindah ke Google; ini hanya jalan kalau gagal.
    if (error) {
      setLoading(false);
      setFailed(true);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {failed && (
        <p
          role="alert"
          className="bg-destructive-tint text-body text-destructive rounded-md px-4 py-3.5 font-extrabold"
        >
          Gagal masuk. Coba lagi.
        </p>
      )}
      <Button
        variant="secondary"
        className={buttonClass}
        onClick={handleClick}
        disabled={loading}
      >
        {loading ? <Loader2Icon className="animate-spin" /> : googleMark}
        {loading ? "Mengarahkan ke Google…" : "Masuk dengan Google"}
      </Button>
    </div>
  );
}

/** Tampil sementara selama tombol asli disiapkan (fallback Suspense). */
export function GoogleSignInPlaceholder() {
  return (
    <Button variant="secondary" className={buttonClass} disabled>
      {googleMark}
      Masuk dengan Google
    </Button>
  );
}
