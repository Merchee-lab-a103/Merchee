import { test } from "node:test";
import assert from "node:assert/strict";

import type { RecapBuyer, RecapProduct } from "@/lib/api/types";

import {
  productSources,
  recapFromLines,
  summarizePackages,
} from "./package-recap";

type Item = RecapBuyer["items"][number];
const item = (
  productId: string,
  options: Record<string, string>,
  packageName: string | null = null,
  quantity = 1,
): Item => ({
  productId,
  productName: productId === "kaos" ? "Kaos" : "Jaket",
  packageName,
  quantity,
  options,
});
const buyer = (subsectionName: string, items: Item[]): RecapBuyer => ({
  orderId: crypto.randomUUID(),
  buyerName: "Pembeli",
  subsectionName,
  items,
});

const buyers = [
  buyer("IT Dev", [
    item("kaos", { Ukuran: "L" }, "Paket"),
    item("jaket", {}, "Paket"),
  ]),
  buyer("UI/UX", [
    item("kaos", { Ukuran: "L" }, "Paket"),
    item("jaket", {}, "Paket"),
  ]),
  buyer("IT Dev", [
    item("kaos", { Ukuran: "M" }, "Paket"),
    item("jaket", {}, "Paket"),
  ]),
  buyer("IT Dev", [item("kaos", { Ukuran: "M" }, null, 2)]),
];

test("summarizePackages: jumlah paket dan isi per paket", () => {
  const [pkg, ...rest] = summarizePackages(buyers);
  assert.equal(rest.length, 0);
  assert.equal(pkg.name, "Paket");
  assert.equal(pkg.count, 3); // pembeli tanpa paket tidak dihitung
  assert.deepEqual(pkg.combos, [
    { items: ["1 Jaket", "1 Kaos (L)"], count: 2 },
    { items: ["1 Jaket", "1 Kaos (M)"], count: 1 },
  ]);
});

test("productSources: barang dari paket vs satuan", () => {
  const sources = productSources(buyers);
  assert.deepEqual(sources.get("kaos"), { pkg: 3, single: 2 });
  assert.deepEqual(sources.get("jaket"), { pkg: 3, single: 0 });
});

test("recapFromLines: jumlah per varian, urutan dari katalog", () => {
  const catalog = [
    { productId: "jaket", name: "Jaket", variants: [] },
    {
      productId: "kaos",
      name: "Kaos",
      variants: [{ typeName: "Ukuran", options: ["M", "L"] }],
    },
  ] as unknown as RecapProduct[];
  const lines = buyers.flatMap((b) => b.items).filter((i) => !i.packageName);
  assert.deepEqual(
    recapFromLines(lines, catalog).map((p) => [
      p.productId,
      p.totalQty,
      p.breakdown,
    ]),
    [["kaos", 2, [{ options: { Ukuran: "M" }, qty: 2 }]]],
  );
});
