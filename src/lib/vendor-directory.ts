// Logika Cari vendor (direktori vendor PIC). Murni, dipakai halaman dan test.
import { tierTotal, type Offer, type Tier } from "@/modules/vendor/model";

/** Barang yang diaktifkan vendor di Ketersediaan. */
export type VendorItem = {
  name: string;
  minimum: number;
  price: number;
  days: number;
};

/** Permintaan penawaran terakhir untuk barang PO yang sedang dicarikan vendor. */
export type QuoteRequest = {
  id: string;
  state: "OPEN" | "SENT" | "REJECTED";
  offer: Offer | null;
  /** Alasan vendor kalau permintaannya ditolak. */
  rejectReason?: string | null;
};

export type DirectoryVendor = {
  /** User id vendor (PortalVendorProfile.userId). */
  id: string;
  name: string;
  city: string;
  doneOrders: number;
  rating: number | null;
  reviewCount: number;
  /** Kutipan ulasan terbaru dari PIC lain. */
  excerpt: string | null;
  capacity: number;
  closedDates: string[];
  items: VendorItem[];
  request: QuoteRequest | null;
  selected: boolean;
};

export type VendorSort = "cheapest" | "fastest" | "rating";

export type DirectoryFilters = {
  item: string;
  quantity: number | null;
  /** "YYYY-MM-DD"; vendor yang baru bisa sampai setelahnya disembunyikan. */
  before: string | null;
  query: string;
  sort: VendorSort;
  /** "YYYY-MM-DD" WIB. */
  today: string;
};

/** Syarat yang tidak dipenuhi vendor: jumlah minimal, kapasitas, atau tanggal sampai. */
export type Unmet = "minimum" | "capacity" | "date";

export type VendorRow = DirectoryVendor & {
  price: number;
  minimum: number;
  arrival: string;
  /** Tingkat harga dari penawaran, atau satu tingkat dari harga mulai vendor. */
  tiers: Tier[];
  quoted: boolean;
  /** Kosong = sanggup. Vendor terpilih selalu kosong. */
  unmet: Unmet[];
};

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Pilihan chip jenis barang dari semua vendor, tanpa duplikat. */
export function itemNames(vendors: DirectoryVendor[]) {
  const names: string[] = [];
  for (const { name } of vendors.flatMap((v) => v.items))
    if (!names.some((n) => same(n, name))) names.push(name.trim());
  return names.sort((a, b) => a.localeCompare(b, "id"));
}

/** Chip awal untuk barang PO: nama sama persis, lalu nama yang terkandung ("Kaos" di "Kaos panitia"). */
export function defaultItem(names: string[], productName: string | null) {
  if (!productName) return names[0] ?? "";
  const lower = productName.toLowerCase();
  return (
    names.find((n) => same(n, productName)) ??
    names
      .filter((n) => lower.includes(n.toLowerCase()))
      .sort((a, b) => b.length - a.length)[0] ??
    names[0] ??
    ""
  );
}

/** "YYYY-MM-DD" digeser `days` hari (negatif = mundur). */
export function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Tanggal selesai setelah `days` hari kerja dari `today`, melewati tanggal tutup vendor. */
export function addWorkDays(today: string, days: number, closed: string[]) {
  const date = new Date(`${today}T00:00:00Z`);
  for (let left = days; left > 0;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (!closed.includes(date.toISOString().slice(0, 10))) left--;
  }
  return date.toISOString().slice(0, 10);
}

/** Harga per pcs sesuai jumlah; tanpa jumlah pakai tingkat terendah; di bawah minimal = null. */
export function unitPrice(tiers: Tier[], quantity: number | null) {
  if (!tiers.length) return null;
  if (quantity === null)
    return [...tiers].sort((a, b) => a.minimum - b.minimum)[0].price;
  const total = tierTotal(tiers, quantity);
  return total === null ? null : total / quantity;
}

/** Keterangan di bawah harga: "≥150 pcs · di bawahnya Rp75.000". */
export function tierNote(
  tiers: Tier[],
  quantity: number | null,
  rupiah: (n: number) => string,
) {
  const sorted = [...tiers].sort((a, b) => a.minimum - b.minimum);
  if (sorted.length <= 1) return "Harga sama untuk semua jumlah";
  const index = sorted.findLastIndex((t) => t.minimum <= (quantity ?? 0));
  if (index > 0)
    return `≥${sorted[index].minimum} pcs · di bawahnya ${rupiah(sorted[index - 1].price)}`;
  return `Lebih murah mulai ${sorted[1].minimum} pcs`;
}

function toRow(v: DirectoryVendor, f: DirectoryFilters): VendorRow | null {
  const offer = v.request?.state === "SENT" ? v.request.offer : null;
  const item = v.items.find((i) => same(i.name, f.item));
  if (!offer && !item) return null;
  const tiers = offer?.tiers ?? [
    { minimum: item!.minimum, price: item!.price },
  ];
  const price = unitPrice(tiers, f.quantity);
  const arrival =
    offer?.delivery ?? addWorkDays(f.today, item!.days, v.closedDates);
  const unmet: Unmet[] = [];
  if (!v.selected) {
    if (price === null) unmet.push("minimum");
    if (f.quantity !== null && f.quantity > v.capacity) unmet.push("capacity");
    if (f.before !== null && arrival > f.before) unmet.push("date");
  }
  return {
    ...v,
    // Di bawah jumlah minimal: tampilkan harga tingkat terendah.
    price: price ?? unitPrice(tiers, null)!,
    minimum: Math.min(...tiers.map((t) => t.minimum)),
    arrival,
    tiers,
    quoted: Boolean(offer),
    unmet,
  };
}

/**
 * Vendor yang membuat barang ini, sudah dicari dan diurutkan. Vendor yang tidak
 * sanggup jumlah atau tanggal tetap tampil di bawah, dengan `unmet` terisi.
 */
export function directoryRows(vendors: DirectoryVendor[], f: DirectoryFilters) {
  const query = f.query.trim().toLowerCase();
  const rows = vendors
    .filter((v) => v.name.toLowerCase().includes(query))
    .map((v) => toRow(v, f))
    .filter((r): r is VendorRow => r !== null);
  const byName = (a: VendorRow, b: VendorRow) =>
    a.name.localeCompare(b.name, "id");
  const compare: Record<VendorSort, (a: VendorRow, b: VendorRow) => number> = {
    cheapest: (a, b) => a.price - b.price || byName(a, b),
    fastest: (a, b) => a.arrival.localeCompare(b.arrival) || byName(a, b),
    rating: (a, b) =>
      (b.rating ?? -1) - (a.rating ?? -1) ||
      b.reviewCount - a.reviewCount ||
      byName(a, b),
  };
  return rows.sort(
    (a, b) =>
      Number(a.unmet.length > 0) - Number(b.unmet.length > 0) ||
      compare[f.sort](a, b),
  );
}
