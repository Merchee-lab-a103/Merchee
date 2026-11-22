"use client";

import { useEffect, useState } from "react";

/** Angka yang naik dari 0 ke `to` saat halaman dibuka. */
export function CountUp({
  to,
  duration = 2000,
}: {
  to: number;
  duration?: number;
}) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = 0;

    function tick(now: number) {
      const t = reduce ? 1 : Math.min((now - start) / duration, 1); // progres 0 → 1
      setValue(Math.round(to * (1 - (1 - t) ** 3))); // cepat di awal, melambat di akhir
      if (t < 1) frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, duration]);

  // Angka akhir disembunyikan di lapisan yang sama untuk "memesan" lebarnya,
  // jadi teks di sebelahnya tidak bergeser.
  return (
    <span className="inline-grid tabular-nums">
      <span className="invisible col-start-1 row-start-1">{to}</span>
      <span className="col-start-1 row-start-1">{value}</span>
    </span>
  );
}
