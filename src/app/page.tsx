import { PublicShell } from "@/components/public-shell";
import {
  GoogleSignInButton,
  GoogleSignInPlaceholder,
} from "@/components/google-sign-in-button";
import { Suspense } from "react";
import { connection } from "next/server";
import { CountUp } from "@/components/count-up";
import { DemoLogin } from "@/components/demo-login";
import { isDemoEnabled } from "@/lib/demo";

const stats = [
  { label: "Kaos · ukuran M", value: 52, suffix: "pcs" },
  { label: "Lunas", value: 133, total: "/ 164", animate: true },
  { label: "Bidang selesai", value: 5, total: "/ 8", animate: true },
];

// Muncul pelan dari bawah saat halaman dibuka (kelas dari tw-animate-css)
const enter =
  "motion-safe:animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out fill-mode-both";

async function SignInOptions() {
  await connection();
  if (isDemoEnabled()) return <DemoLogin />;
  return (
    <Suspense fallback={<GoogleSignInPlaceholder />}>
      <GoogleSignInButton />
    </Suspense>
  );
}

export default function HomePage() {
  return (
    <PublicShell>
      <main className="mx-auto grid w-full max-w-280 flex-1 content-start items-center gap-7 sm:content-center sm:gap-10 sm:pb-16 lg:grid-cols-2">
        {/* Kolom kiri: judul besar */}
        <section className="flex flex-col gap-8 pt-3 sm:pt-0">
          <div className={`flex flex-col gap-3 sm:gap-4 ${enter}`}>
            <h1 className="text-[38px] leading-[1.06] font-extrabold tracking-[-0.035em] sm:text-[58px] sm:leading-[1.04]">
              Buka PO merch tanpa{" "}
              <span className="text-primary">spreadsheet</span>
            </h1>
            <p className="text-body-lg text-foreground-secondary max-w-125 sm:text-[18px] sm:leading-[1.55]">
              Pesan, bayar, rekap ke vendor, pembagian, sampai pembukuan di satu
              tempat.
            </p>
          </div>

          {/* Angka sesuai prototype */}
          <dl className={`hidden grid-cols-3 gap-3 sm:grid ${enter} delay-150`}>
            {stats.map((s) => (
              <div
                key={s.label}
                className="bg-card shadow-card flex flex-col gap-1 rounded-lg border p-4"
              >
                <dt className="text-label text-muted-foreground">{s.label}</dt>
                <dd className="text-[26px] leading-tight font-extrabold tracking-tight">
                  {s.animate ? <CountUp to={s.value} /> : s.value} {s.suffix}
                  {s.total && (
                    <span className="text-body-sm text-muted-foreground font-semibold">
                      {s.total}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Kolom kanan: kartu masuk */}
        <section
          className={`${enter} bg-card shadow-form flex flex-col gap-5 rounded-2xl border px-5 py-6 delay-300 sm:rounded-[28px] sm:px-10 sm:py-11`}
        >
          <div className="flex flex-col gap-1.5 sm:gap-2">
            <h2 className="text-h4 sm:text-[32px] sm:leading-tight">
              Masuk ke Merchee
            </h2>
            <p className="text-body text-foreground-secondary sm:text-body-lg">
              Dapat link PO dari panitia? Masuk dulu.
            </p>
          </div>
          <Suspense fallback={<div aria-hidden="true" className="h-14" />}>
            <SignInOptions />
          </Suspense>
        </section>
      </main>
    </PublicShell>
  );
}
