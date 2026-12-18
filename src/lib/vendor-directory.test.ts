import { test } from "node:test";
import assert from "node:assert/strict";

import {
  addWorkDays,
  defaultItem,
  directoryRows,
  itemNames,
  shiftDate,
  tierNote,
  unitPrice,
  type DirectoryFilters,
  type DirectoryVendor,
} from "./vendor-directory";

const vendor = (
  id: string,
  over: Partial<DirectoryVendor> = {},
): DirectoryVendor => ({
  id,
  name: id,
  city: "Depok",
  doneOrders: 0,
  rating: null,
  reviewCount: 0,
  excerpt: null,
  capacity: 500,
  closedDates: [],
  items: [{ name: "Kaos", minimum: 24, price: 70_000, days: 5 }],
  request: null,
  selected: false,
  ...over,
});
const filters = (over: Partial<DirectoryFilters> = {}): DirectoryFilters => ({
  item: "Kaos",
  quantity: 100,
  before: null,
  query: "",
  sort: "cheapest",
  today: "2026-12-01",
  ...over,
});
const ids = (v: DirectoryVendor[], f: DirectoryFilters) =>
  directoryRows(v, f).map((r) => r.id);

test("chip barang unik dan cocok dengan nama barang PO", () => {
  const names = itemNames([
    vendor("a"),
    vendor("b", {
      items: [
        { name: "kaos", minimum: 1, price: 1, days: 1 },
        { name: "Hoodie", minimum: 1, price: 1, days: 1 },
      ],
    }),
  ]);
  assert.deepEqual(names, ["Hoodie", "Kaos"]);
  assert.equal(defaultItem(names, "KAOS"), "Kaos");
  assert.equal(defaultItem(names, "Kaos panitia"), "Kaos");
  assert.equal(defaultItem(names, "Jaket"), "Hoodie");
  assert.equal(defaultItem([], "Jaket"), "");
});

test("tanggal sampai melewati tanggal tutup vendor", () => {
  assert.equal(addWorkDays("2026-12-01", 3, []), "2026-12-04");
  assert.equal(
    addWorkDays("2026-12-01", 3, ["2026-12-02", "2026-12-04"]),
    "2026-12-06",
  );
  // Lintas bulan.
  assert.equal(addWorkDays("2026-11-29", 3, []), "2026-12-02");
  // Default "Sampai sebelum" = 4 hari sebelum pembagian.
  assert.equal(shiftDate("2026-12-02", -4), "2026-11-28");
});

test("harga per pcs mengikuti tingkat jumlah", () => {
  const tiers = [
    { minimum: 50, price: 80_000 },
    { minimum: 150, price: 70_000 },
    { minimum: 100, price: 75_000 },
  ];
  assert.equal(unitPrice(tiers, 120), 75_000);
  assert.equal(unitPrice(tiers, 150), 70_000);
  assert.equal(unitPrice(tiers, 49), null);
  assert.equal(unitPrice(tiers, null), 80_000);

  const rp = (n: number) => `Rp${n}`;
  assert.equal(tierNote(tiers, 164, rp), "≥150 pcs · di bawahnya Rp75000");
  assert.equal(tierNote(tiers, 60, rp), "Lebih murah mulai 100 pcs");
  assert.equal(
    tierNote(tiers.slice(0, 1), 60, rp),
    "Harga sama untuk semua jumlah",
  );
});

test("vendor yang tidak sanggup tetap tampil di bawah dengan alasannya", () => {
  const vendors = [
    vendor("minimal", {
      items: [{ name: "Kaos", minimum: 150, price: 60_000, days: 5 }],
    }),
    vendor("kapasitas", { capacity: 50 }),
    vendor("lambat", {
      items: [{ name: "Kaos", minimum: 1, price: 60_000, days: 30 }],
    }),
    vendor("hoodie", {
      items: [{ name: "Hoodie", minimum: 1, price: 1, days: 1 }],
    }),
    vendor("sanggup"),
  ];
  const rows = directoryRows(vendors, filters({ before: "2026-12-10" }));
  assert.deepEqual(
    rows.map((r) => [r.id, r.unmet]),
    [
      ["sanggup", []],
      ["lambat", ["date"]],
      ["minimal", ["minimum"]],
      ["kapasitas", ["capacity"]],
    ],
  );
  // Di bawah minimal tetap ada harga: tingkat terendah.
  assert.equal(rows[2].price, 60_000);
  // Tanpa jumlah dan tanggal: semua vendor kaos sanggup.
  assert.deepEqual(
    ids(vendors, filters({ quantity: null, before: null })).sort(),
    ["kapasitas", "lambat", "minimal", "sanggup"],
  );
  assert.ok(
    directoryRows(vendors, filters({ quantity: null, before: null })).every(
      (r) => !r.unmet.length,
    ),
  );
  // Vendor terpilih tidak pernah dianggap tidak sanggup.
  vendors[1].selected = true;
  assert.deepEqual(
    directoryRows(vendors, filters({ before: "2026-12-10" }))
      .filter((r) => !r.unmet.length)
      .map((r) => r.id),
    ["kapasitas", "sanggup"],
  );
});

test("penawaran vendor menggantikan harga mulai dan tanggal", () => {
  const [row] = directoryRows(
    [
      vendor("a", {
        items: [],
        request: {
          id: "q",
          state: "SENT",
          offer: {
            tiers: [
              { minimum: 50, price: 80_000 },
              { minimum: 100, price: 75_000 },
            ],
            delivery: "2026-12-08",
            dp: 50,
            total: 9_000_000,
          },
        },
      }),
    ],
    filters({ quantity: 120 }),
  );
  assert.equal(row.price, 75_000);
  assert.equal(row.minimum, 50);
  assert.equal(row.arrival, "2026-12-08");
  assert.equal(row.quoted, true);
});

test("cari nama dan urutkan termurah, tercepat, rating", () => {
  const vendors = [
    vendor("Kaosin", {
      rating: 4.7,
      reviewCount: 18,
      items: [{ name: "Kaos", minimum: 1, price: 68_000, days: 6 }],
    }),
    vendor("Sinar Jaya", {
      rating: 4.8,
      reviewCount: 12,
      items: [{ name: "Kaos", minimum: 1, price: 70_000, days: 5 }],
    }),
    vendor("Baru", {
      items: [{ name: "Kaos", minimum: 1, price: 69_000, days: 2 }],
    }),
  ];
  assert.deepEqual(ids(vendors, filters()), ["Kaosin", "Baru", "Sinar Jaya"]);
  assert.deepEqual(ids(vendors, filters({ sort: "fastest" })), [
    "Baru",
    "Sinar Jaya",
    "Kaosin",
  ]);
  assert.deepEqual(ids(vendors, filters({ sort: "rating" })), [
    "Sinar Jaya",
    "Kaosin",
    "Baru",
  ]);
  assert.deepEqual(ids(vendors, filters({ query: "sinar" })), ["Sinar Jaya"]);
});
