// SEMENTARA: stub rekap & vendor di BE masih memakai bentuk lama. Fungsi di sini
// mengubahnya ke bentuk yang dipakai FE (lihat tipe di types.ts). Data yang sudah
// berbentuk seperti itu diteruskan apa adanya, jadi begitu BE mengirim bentuk yang sama
// file ini bisa dihapus dan endpoints.ts langsung memakai response-nya.

import type {
  Distribution,
  DistributionDetail,
  DistributionMember,
  DistributionSubsection,
  HrSubsection,
  Product,
  RecapBuyer,
  RecapProduct,
  RecapVariant,
  Shortage,
  VendorBankAccount,
  VendorOrder,
} from "./types";

type Loose = Record<string, unknown>;

/**
 * Belum ada foto dan urutan varian, jadi keduanya diambil dari data barang (`GET /products`).
 */
export function toRecapProduct(raw: Loose, product?: Product): RecapProduct {
  if (Array.isArray(raw.breakdown)) return raw as RecapProduct;
  const rows = (raw.variantBreakdown ?? []) as Loose[];
  const breakdown = rows.map(({ qty, selectedOptions, ...rest }) => ({
    options: Object.fromEntries(
      Object.entries((selectedOptions as Loose | undefined) ?? rest).map(
        ([typeName, option]) => [typeName, String(option)],
      ),
    ),
    qty: Number(qty),
  }));
  return {
    productId: String(raw.productId),
    name: String(raw.name),
    imageUrl: (raw.imageUrl as string) ?? product?.imageUrl ?? null,
    vendorName: (raw.vendorName as string) ?? null,
    vendorSource: (raw.vendorSource as string) ?? null,
    totalQty: Number(raw.totalQty),
    variants: mergeVariants(product?.variants ?? [], breakdown),
    breakdown: breakdown.length
      ? breakdown
      : [{ options: {}, qty: Number(raw.totalQty) }],
  };
}

/**
 * Urutan jenis & opsi mengikuti isian PIC. Opsi yang sudah dipesan tapi tidak ada lagi
 * di data barang (mis. dihapus setelah ada pesanan) tetap ditambahkan di belakang.
 */
function mergeVariants(
  base: RecapVariant[],
  breakdown: RecapProduct["breakdown"],
): RecapVariant[] {
  const variants = base.map(({ typeName, options }) => ({
    typeName,
    options: [...options],
  }));
  for (const { options } of breakdown)
    for (const [typeName, option] of Object.entries(options)) {
      let variant = variants.find((v) => v.typeName === typeName);
      if (!variant) variants.push((variant = { typeName, options: [] }));
      if (!variant.options.includes(option)) variant.options.push(option);
    }
  return variants;
}

/** Stub lama: `items: ["Kaos Panitia (L, Pendek)", "Tumbler"]`. */
export function toRecapBuyer(raw: Loose): RecapBuyer {
  const items = (raw.items ?? []) as unknown[];
  return {
    ...(raw as RecapBuyer),
    items: items.map((item) =>
      typeof item === "string"
        ? { productName: item, packageName: null, quantity: 1, options: {} }
        : (item as RecapBuyer["items"][number]),
    ),
  };
}

/** Stub lama: `bankAccount: "BCA 1234567890 a.n. Sinar Jaya"`. */
function toBankAccount(value: unknown): VendorBankAccount | null {
  if (!value) return null;
  if (typeof value !== "string") return value as VendorBankAccount;
  const match = value.match(/^(\S+)\s+(\S+)\s+a\.n\.\s+(.+)$/);
  return match
    ? { providerCode: match[1], accountNumber: match[2], accountName: match[3] }
    : { providerCode: "", accountNumber: value, accountName: "" };
}

/** Stub lama: array langsung, `dpAmount`, `dpProofUrl`, item tanpa `productId`/`subtotal`. */
export function toVendorOrders(raw: unknown): VendorOrder[] {
  const list = Array.isArray(raw)
    ? raw
    : ((raw as { vendorOrders?: unknown[] }).vendorOrders ?? []);
  return (list as Loose[]).map((vo) => {
    const items = ((vo.items ?? []) as Loose[]).map((item) => ({
      productId: (item.productId as string) ?? null,
      productName: String(item.productName),
      qty: Number(item.qty),
      costPerPiece: Number(item.costPerPiece),
      subtotal:
        item.subtotal !== undefined
          ? Number(item.subtotal)
          : Number(item.qty) * Number(item.costPerPiece),
    }));
    return {
      id: String(vo.id),
      vendorName: String(vo.vendorName),
      vendorSource: (vo.vendorSource as string) ?? null,
      paymentScheme:
        (vo.paymentScheme as VendorOrder["paymentScheme"]) ?? "DP_50",
      sendStatus: (vo.sendStatus as VendorOrder["sendStatus"]) ?? "NOT_SENT",
      sentAt: (vo.sentAt as string) ?? null,
      paymentStatus:
        (vo.paymentStatus as VendorOrder["paymentStatus"]) ?? "UNPAID",
      bankAccount: toBankAccount(vo.bankAccount),
      items,
      totalCost: Number(vo.totalCost),
      payNowAmount: Number(vo.payNowAmount ?? vo.dpAmount ?? vo.totalCost),
      proofUrl: ((vo.proofUrl ?? vo.dpProofUrl) as string) ?? null,
    };
  });
}

/** Stub lama: item kartu bidang tanpa `hrAccessToken` dan `shortages`. */
export function toDistribution(raw: Loose): Distribution {
  return {
    ...(raw as Distribution),
    subsections: ((raw.subsections ?? []) as Loose[]).map((s) => ({
      ...(s as DistributionSubsection),
      hrAccessToken: (s.hrAccessToken as string) ?? null,
      shortages: (s.shortages as Shortage[]) ?? [],
    })),
  };
}

/** Stub lama: anggota memakai `items` (teks), bukan `packageSummary`. */
function toMember(raw: Loose): DistributionMember {
  return {
    orderId: String(raw.orderId),
    buyerName: String(raw.buyerName),
    packageSummary: String(raw.packageSummary ?? raw.items ?? ""),
    claimed: Boolean(raw.claimed),
  };
}

export function toDistributionDetail(raw: Loose): DistributionDetail {
  return {
    ...(raw as DistributionDetail),
    shortages: (raw.shortages as Shortage[]) ?? [],
    members: ((raw.members ?? []) as Loose[]).map(toMember),
  };
}

/**
 * Stub lama: `packageSummary: [{ name: "Paket Staff", qty: 12 }]` (per paket),
 * tanpa nama organisasi dan jumlah per barang.
 */
export function toHrSubsection(raw: Loose): HrSubsection {
  const legacy = (raw.packageSummary ?? []) as { name: string; qty: number }[];
  return {
    organizationName: (raw.organizationName as string) ?? null,
    poTitle: String(raw.poTitle),
    subsectionName: String(raw.subsectionName),
    picName: String(raw.picName),
    picWhatsapp: String(raw.picWhatsapp),
    distributionDate: (raw.distributionDate as string) ?? null,
    distributionLocation: (raw.distributionLocation as string) ?? null,
    receivedConfirmed: Boolean(raw.receivedConfirmed),
    shortages: (raw.shortages as Shortage[]) ?? [],
    packageCount:
      (raw.packageCount as number) ?? legacy.reduce((n, p) => n + p.qty, 0),
    products: (raw.products as HrSubsection["products"]) ?? legacy,
    members: ((raw.members ?? []) as Loose[]).map(toMember),
  };
}
