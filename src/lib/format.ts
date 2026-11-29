const TZ = "Asia/Jakarta";

/** 85000 → "Rp85.000" */
export function rupiah(value: number) {
  return `Rp${value.toLocaleString("id-ID")}`;
}

/** 2516582 → "2,4 MB", 49152 → "48 KB" */
export function fileSize(bytes: number) {
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${mb.toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
}

/** ISO → "20 Nov, 23:59" (WIB) */
export function shortDateTime(iso: string) {
  const d = new Date(iso);
  const date = d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: TZ,
  });
  const time = d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: TZ,
  });
  return `${date}, ${time.replace(".", ":")}`;
}

/** ISO → "12 Des", atau "12 Des 2026" dengan `withYear` (WIB) */
export function shortDate(iso: string, withYear = false) {
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    ...(withYear && { year: "numeric" }),
    timeZone: TZ,
  });
}

/** ISO → "YYYY-MM-DDTHH:mm" (WIB). */
export function toLocalInput(iso: string | null, withTime = true) {
  if (!iso) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: TZ,
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return withTime ? `${date}T${parts.hour}:${parts.minute}` : date;
}

/** "YYYY-MM-DDTHH:mm" / "YYYY-MM-DD" (WIB) → ISO dengan offset +07:00. */
export function fromLocalInput(value: string) {
  return value.includes("T") ? `${value}:00+07:00` : `${value}T00:00:00+07:00`;
}

/**
 * "0812 4471 9026" → "https://wa.me/6281244719026".
 * Nomor kosong → "https://wa.me/?text=…" (pengguna memilih sendiri chat/grup tujuannya).
 */
export function waLink(phone: string, text?: string) {
  const digits = phone.replace(/\D/g, "").replace(/^0/, "62");
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${digits}${query}`;
}

/**
 * Link berbagi Google Drive bukan link gambar langsung, jadi ubah ke link gambarnya.
 * Link lain dikembalikan apa adanya.
 */
export function imageLinkSrc(url: string) {
  const id = url.match(
    /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]+)/,
  )?.[1];
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w1000` : url;
}

/** Link PO untuk pembeli, memakai origin halaman ini. Hanya dipanggil di browser. */
export function publicPoUrl(slug: string) {
  return `${location.origin}/po/${slug}`;
}
