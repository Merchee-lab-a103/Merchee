"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { LoadError } from "@/components/load-failed";
import { Button } from "@/components/ui/button";
import {
  getDistribution,
  getDistributionDetail,
  getPo,
} from "@/lib/api/endpoints";
import { useApi } from "@/lib/api/use-api";
import { shortDate } from "@/lib/format";

/**
 * Cetak daftar per bidang: satu halaman per bidang (nama HR, anggota, isi paket,
 * kolom centang). Begitu data siap, dialog cetak browser langsung dibuka.
 */
export function PrintDistribution() {
  const { poId } = useParams<{ poId: string }>();
  // Belum ada endpoint cetak: ambil detail tiap bidang lalu gabungkan di sini.
  const { data, error, reload } = useApi(
    `print-distribution:${poId}`,
    async () => {
      const [po, distribution] = await Promise.all([
        getPo(poId),
        getDistribution(poId),
      ]);
      const details = await Promise.all(
        distribution.subsections.map((s) => getDistributionDetail(poId, s.id)),
      );
      return {
        po,
        sections: distribution.subsections.map((s, i) => ({
          ...s,
          members: details[i].members,
        })),
      };
    },
  );

  useEffect(() => {
    if (data) window.print();
  }, [data]);

  if (error)
    return (
      <main className="p-6">
        <LoadError error={error} title="Daftar gagal dimuat" onRetry={reload} />
      </main>
    );
  if (!data)
    return (
      <p className="text-body-sm text-foreground-secondary p-6">
        Menyiapkan daftar…
      </p>
    );

  const { po, sections } = data;
  const when = [
    po.distributionDate && shortDate(po.distributionDate),
    po.distributionLocation,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <main className="bg-card min-h-dvh print:bg-white">
      <div className="bg-card sticky top-0 flex items-center justify-between gap-3 border-b px-6 py-3 print:hidden">
        <Link
          href={`/dashboard/po/${poId}/pembagian`}
          className="text-body-sm text-primary font-bold hover:underline"
        >
          ← Kembali ke pembagian
        </Link>
        <Button onClick={() => window.print()}>Cetak</Button>
      </div>

      {!sections.length && (
        <p className="text-body-sm text-foreground-secondary p-6">
          Belum ada bidang.
        </p>
      )}
      {sections.map((s) => (
        <section
          key={s.id}
          className="mx-auto flex max-w-200 break-after-page flex-col gap-4 px-6 py-8 print:px-0 print:py-0"
        >
          <header className="flex flex-col gap-1 border-b-2 border-black pb-3">
            <p className="text-label">
              {po.title}
              {when && ` · ${when}`}
            </p>
            <h1 className="text-h3">Bidang {s.name}</h1>
            <p className="text-body-sm">
              HR <b>{s.hrName}</b> · {s.hrWhatsapp} · {s.members.length} anggota
            </p>
          </header>
          <table className="text-body-sm w-full border-collapse">
            <thead>
              <tr className="border-b border-black text-left">
                <th className="w-10 py-2 font-bold">No</th>
                <th className="py-2 font-bold">Nama</th>
                <th className="py-2 font-bold">Isi paket &amp; ukuran</th>
                <th className="w-20 py-2 text-center font-bold">Diambil</th>
              </tr>
            </thead>
            <tbody>
              {s.members.map((m, i) => (
                <tr
                  key={m.orderId}
                  className="break-inside-avoid border-b border-gray-300"
                >
                  <td className="py-2.5 align-top">{i + 1}</td>
                  <td className="py-2.5 align-top font-bold">{m.buyerName}</td>
                  <td className="py-2.5 align-top">{m.packageSummary}</td>
                  <td className="py-2.5 text-center align-top">
                    <span className="inline-block size-5 border-2 border-black" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </main>
  );
}
