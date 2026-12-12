import { test } from "node:test";
import assert from "node:assert/strict";

import type { ArrivalRow } from "@/lib/api/types";
import {
  allocationProblem,
  arrivalTabs,
  defaultAllocation,
  groupProducts,
  productStatus,
  shortageText,
  variantGrid,
} from "./arrival-form";

const variants = [
  { typeName: "Lengan", options: ["Pendek", "Panjang"] },
  { typeName: "Ukuran", options: ["S", "M", "L"] },
];
const row = (
  ukuran: string,
  lengan: string,
  over: Partial<ArrivalRow> = {},
): ArrivalRow => ({
  productId: "kaos",
  variantKey: `${ukuran}/${lengan}`,
  name: "Kaos",
  options: { Ukuran: ukuran, Lengan: lengan },
  variants,
  promisedQty: 10,
  receivedQty: null,
  recordedAt: null,
  shortages: [],
  subsections: [],
  ...over,
});

test("tabel varian: jenis dengan pilihan terbanyak jadi baris", () => {
  const [kaos] = groupProducts([row("S", "Pendek"), row("L", "Panjang")]);
  const grid = variantGrid(kaos)!;
  assert.equal(grid.rowType.typeName, "Ukuran");
  assert.equal(grid.colType?.typeName, "Lengan");
  // M tidak dipesan, jadi tidak tampil.
  assert.deepEqual(grid.rows, ["S", "L"]);
  assert.equal(grid.cell("L", "Panjang")?.variantKey, "L/Panjang");
  assert.equal(grid.cell("L", "Pendek"), undefined);
});

test("teks kekurangan", () => {
  assert.equal(shortageText(row("L", "Panjang"), 1), "Kurang 1 Kaos L Panjang");
});

test("kekurangan dibagi ke bidang dengan pesanan terbanyak dulu", () => {
  const r = row("L", "Panjang", {
    promisedQty: 10,
    subsections: [
      { id: "acara", name: "Acara", orderedQty: 2 },
      { id: "humas", name: "Humas", orderedQty: 8 },
    ],
  });
  assert.deepEqual(defaultAllocation(r, 9), { humas: 8, acara: 1 });
  assert.equal(allocationProblem(r, 9, { humas: 8, acara: 1 }), null);
  assert.equal(
    allocationProblem(r, 9, { humas: 8 }),
    "Bagikan 1 lagi ke bidang.",
  );
  assert.match(allocationProblem(r, 2, { acara: 3 })!, /melebihi/);
  // Pembagian tersimpan dipakai kalau masih cocok.
  const saved = { ...r, shortages: [{ subsectionId: "acara", missingQty: 1 }] };
  assert.deepEqual(defaultAllocation(saved, 1), { acara: 1 });
});

test("sisa kekurangan boleh tertampung pesanan tanpa bidang", () => {
  const r = row("L", "Panjang", {
    promisedQty: 10,
    subsections: [{ id: "acara", name: "Acara", orderedQty: 4 }],
  });
  assert.equal(allocationProblem(r, 6, {}), null);
  assert.equal(allocationProblem(r, 7, {}), "Bagikan 1 lagi ke bidang.");
});

test("status barang datang", () => {
  assert.deepEqual(productStatus([row("S", "Pendek")]), { kind: "PENDING" });
  assert.deepEqual(
    productStatus([
      row("S", "Pendek", { receivedQty: 10, recordedAt: "2026-11-27" }),
      row("L", "Panjang"),
    ]),
    { kind: "PARTIAL" },
  );
  assert.deepEqual(productStatus([row("S", "Pendek", { receivedQty: 9 })]), {
    kind: "SHORT",
    missing: 1,
  });
  assert.deepEqual(
    productStatus([
      row("S", "Pendek", { receivedQty: 10, recordedAt: "2026-11-27" }),
      row("L", "Panjang", { receivedQty: 12, recordedAt: "2026-11-28" }),
    ]),
    { kind: "COMPLETE", at: "2026-11-28" },
  );
});

test("tab per vendor, toko online digabung", () => {
  const rows = [
    row("S", "Pendek"),
    { ...row("S", "Pendek"), productId: "sticker" },
    { ...row("S", "Pendek"), productId: "tumbler" },
    { ...row("S", "Pendek"), productId: "pin" },
  ];
  const tabs = arrivalTabs(
    [
      {
        id: "vo1",
        vendorName: "Sinar Jaya",
        paymentScheme: "DP_50",
        items: [{ productId: "kaos" }],
      },
      {
        id: "vo2",
        vendorName: "Stickerin",
        paymentScheme: "ONLINE_STORE",
        items: [{ productId: "sticker" }],
      },
      {
        id: "vo3",
        vendorName: "Tumblr.co",
        paymentScheme: "ONLINE_STORE",
        items: [{ productId: "tumbler" }],
      },
    ],
    rows,
  );
  assert.deepEqual(
    tabs.map((t) => [t.label, t.productIds]),
    [
      ["Sinar Jaya", ["kaos"]],
      ["Toko online", ["sticker", "tumbler"]],
      ["Lainnya", ["pin"]],
    ],
  );
});
