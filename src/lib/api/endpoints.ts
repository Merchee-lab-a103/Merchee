import { ApiError, apiFetch } from "./client";
import { toRecapProduct } from "./recap-adapter";
import type {
  CreatePoBody,
  ArrivalInput,
  Distribution,
  DistributionDetail,
  HrSubsection,
  Finance,
  Me,
  OrderStatus,
  OrdersSummary,
  Organization,
  Package,
  PackageBody,
  PaymentMethod,
  PaymentMethodBody,
  PaymentProvider,
  PicOrder,
  PicOrderDetail,
  PoDetail,
  PoStatus,
  PoListItem,
  PreOrder,
  Product,
  ProductBody,
  ProductVendorBody,
  ProofToReview,
  QuoteRequestBody,
  Production,
  PublishResult,
  RecapBuyer,
  ReportFormat,
  ReportSection,
  RecapSubsection,
  Schedule,
  ScheduleBody,
  DistributionBody,
  Subsection,
  SubsectionBody,
  PayVendorDpBody,
  SendVendorOrderBody,
  Shortage,
  UnpaidReminder,
  UploadResult,
  VerifyOrderBody,
  VendorDirectory,
  VendorOrder,
  VendorReviews,
} from "./types";
import type { QuoteRequest } from "@/lib/vendor-directory";

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});
const po = (poId: string) => `/api/pos/${encodeURIComponent(poId)}`;

export const getMe = () => apiFetch<Me>("/api/me");

export const listPos = () => apiFetch<PoListItem[]>("/api/pos");
export const createPo = (body: CreatePoBody) =>
  apiFetch<PreOrder & { organization: Organization }>(
    "/api/pos",
    send("POST", body),
  );
export const getPo = (poId: string) => apiFetch<PoDetail>(po(poId));

export const listProducts = (poId: string) =>
  apiFetch<Product[]>(`${po(poId)}/products`);
export const createProduct = (poId: string, body: ProductBody) =>
  apiFetch<Product>(`${po(poId)}/products`, send("POST", body));
export const updateProduct = (
  poId: string,
  productId: string,
  body: Partial<ProductBody>,
) =>
  apiFetch<Product>(
    `${po(poId)}/products/${encodeURIComponent(productId)}`,
    send("PATCH", body),
  );
/** Barang yang masih ada di paket ditolak (409), kecuali pakai `force`. */
export const deleteProduct = (poId: string, productId: string, force = false) =>
  apiFetch<{ deletedId: string; forced: boolean }>(
    `${po(poId)}/products/${encodeURIComponent(productId)}${force ? "?force=true" : ""}`,
    send("DELETE"),
  );
export const updateProductVendor = (
  poId: string,
  productId: string,
  body: ProductVendorBody,
) =>
  apiFetch<ProductVendorBody & { poId: string; productId: string }>(
    `${po(poId)}/products/${encodeURIComponent(productId)}/vendor`,
    send("PUT", body),
  );

export const listPackages = (poId: string) =>
  apiFetch<Package[]>(`${po(poId)}/packages`);
export const createPackage = (poId: string, body: PackageBody) =>
  apiFetch<Package>(`${po(poId)}/packages`, send("POST", body));
export const updatePackage = (
  poId: string,
  packageId: string,
  body: Partial<PackageBody>,
) =>
  apiFetch<Package>(
    `${po(poId)}/packages/${encodeURIComponent(packageId)}`,
    send("PATCH", body),
  );

export const deletePackage = (poId: string, packageId: string) =>
  apiFetch<{ deletedId: string }>(
    `${po(poId)}/packages/${encodeURIComponent(packageId)}`,
    send("DELETE"),
  );

export const listSubsections = (poId: string) =>
  apiFetch<Subsection[]>(`${po(poId)}/subsections`);
export const createSubsection = (poId: string, body: SubsectionBody) =>
  apiFetch<Subsection>(`${po(poId)}/subsections`, send("POST", body));
export const updateSubsection = (
  poId: string,
  subsectionId: string,
  body: Partial<SubsectionBody>,
) =>
  apiFetch<Subsection>(
    `${po(poId)}/subsections/${encodeURIComponent(subsectionId)}`,
    send("PATCH", body),
  );

export const updateSchedule = (
  poId: string,
  body: ScheduleBody | DistributionBody,
) =>
  apiFetch<Omit<Schedule, "editable"> & { poId: string }>(
    `${po(poId)}/schedule`,
    send("PATCH", body),
  );

export const listPaymentMethods = (poId: string) =>
  apiFetch<PaymentMethod[]>(`${po(poId)}/payment-methods`);
export const createPaymentMethod = (poId: string, body: PaymentMethodBody) =>
  apiFetch<PaymentMethod>(`${po(poId)}/payment-methods`, send("POST", body));
export const updatePaymentMethod = (
  poId: string,
  methodId: string,
  body: Partial<PaymentMethodBody>,
) =>
  apiFetch<PaymentMethod>(
    `${po(poId)}/payment-methods/${encodeURIComponent(methodId)}`,
    send("PATCH", body),
  );
export const deletePaymentMethod = (poId: string, methodId: string) =>
  apiFetch<{ deletedId: string }>(
    `${po(poId)}/payment-methods/${encodeURIComponent(methodId)}`,
    send("DELETE"),
  );
export const listPaymentProviders = () =>
  apiFetch<PaymentProvider[]>("/api/payment-providers");

/** Kalau data belum lengkap: 409 + `details.missingItems`. */
export const publishPo = (poId: string) =>
  apiFetch<PublishResult>(`${po(poId)}/publish`, send("POST"));

export function uploadFile(
  file: File,
  poId: string,
  kind: "PRODUCT_IMAGE" | "DESIGN" | "VENDOR_PROOF",
) {
  const body = new FormData();
  body.append("file", file);
  body.append("poId", poId);
  body.append("kind", kind);
  return apiFetch<UploadResult>("/api/uploads", { method: "POST", body });
}

// Pesanan & verifikasi bayar (PIC)
const orders = (poId: string) => `${po(poId)}/orders`;

export const listOrders = (poId: string) =>
  apiFetch<{ items: PicOrder[] }>(orders(poId)).then((r) => r.items);
export const getOrdersSummary = (poId: string) =>
  apiFetch<OrdersSummary>(`${orders(poId)}/summary`);
export const listProofsToReview = (poId: string) =>
  apiFetch<{ queue: ProofToReview[] }>(
    `${orders(poId)}/verification-queue`,
  ).then((r) => r.queue);
/** 409 `INVALID_STATUS` kalau pesanan sudah tidak menunggu dicek. */
export const verifyOrder = (
  poId: string,
  orderId: string,
  body: VerifyOrderBody,
) =>
  apiFetch<{ orderId: string; status: OrderStatus }>(
    `${orders(poId)}/${encodeURIComponent(orderId)}/verify`,
    send("PATCH", body),
  );
export const getUnpaidReminder = (poId: string) =>
  apiFetch<UnpaidReminder>(`${orders(poId)}/unpaid-reminder`);

export const sendUnpaidReminder = (poId: string, orderId?: string) =>
  apiFetch<{ queued: number; alreadyRequested: number }>(
    `${orders(poId)}/unpaid-reminder`,
    {
      method: "POST",
      body: JSON.stringify(orderId ? { orderId } : { all: true }),
    },
  );
/** Hanya PO yang Dibuka; selain itu 409. */
export const closePo = (poId: string) =>
  apiFetch<{ id: string; status: PoStatus; closedAt: string }>(
    `${po(poId)}/close`,
    send("POST"),
  );

/** Gambar bukti transfer; bisa dibuka pembeli dan PIC pemilik PO. */
export const paymentProofSrc = (orderId: string) =>
  `/api/orders/${encodeURIComponent(orderId)}/payment-proof`;

// Rekap & kirim (tahap 3)
type Loose = Record<string, unknown>;

/** Data barang ikut diambil untuk foto & urutan varian yang belum dikirim rekap. */
export async function getRecapByProduct(poId: string) {
  const [recap, products] = await Promise.all([
    apiFetch<{ products: Loose[] }>(`${po(poId)}/recap/by-product`),
    listProducts(poId),
  ]);
  return recap.products.map((raw) =>
    toRecapProduct(
      raw,
      products.find((p) => p.id === raw.productId),
    ),
  );
}
export const getRecapBySubsection = (poId: string) =>
  apiFetch<{ subsections: RecapSubsection[] }>(
    `${po(poId)}/recap/by-subsection`,
  ).then((r) => r.subsections);
export const getRecapByBuyer = (poId: string) =>
  apiFetch<{ buyers: RecapBuyer[] }>(`${po(poId)}/recap/by-buyer`).then(
    (r) => r.buyers,
  );
/** File .xlsx; nama file dari header Content-Disposition. */
export const recapExportUrl = (poId: string) => `${po(poId)}/recap/export`;

export const listVendorOrders = (poId: string) =>
  apiFetch<{ orders: VendorOrder[]; missingAssignment: boolean }>(
    `${po(poId)}/vendor-orders`,
  );
/** 409 `VENDOR_ORDER_INCOMPLETE` kalau bukti/rekening belum ada. */
export const sendVendorOrder = (
  poId: string,
  vendorOrderId: string,
  body: SendVendorOrderBody = {},
) =>
  apiFetch<{ allVendorsSent: boolean; sentAt: string }>(
    `${po(poId)}/vendor-orders/${encodeURIComponent(vendorOrderId)}/send`,
    send("POST", body),
  );
/** Rincian ukuran untuk satu vendor (Sprint 1: diunduh lalu dikirim PIC sendiri). */
export const vendorSpecUrl = (poId: string, vendorOrderId: string) =>
  `${po(poId)}/vendor-orders/${encodeURIComponent(vendorOrderId)}/export-spec`;

export const getProduction = (poId: string) =>
  apiFetch<Production>(`${po(poId)}/production`);
export const startProduction = (poId: string, estimatedArrivalDate?: string) =>
  apiFetch<Pick<Production, "productionStartedAt" | "estimatedArrivalDate">>(
    `${po(poId)}/production`,
    send("POST", { estimatedArrivalDate }),
  );
export const recordArrivals = (
  poId: string,
  items: ArrivalInput[],
  /** Tanggal datang "YYYY-MM-DD"; kosong = hari ini. */
  arrivedOn?: string,
) =>
  apiFetch<{ allArrived: boolean }>(
    `${po(poId)}/arrivals`,
    send("POST", { items, arrivedOn }),
  );
export const payVendorDp = (
  poId: string,
  vendorOrderId: string,
  body: PayVendorDpBody,
) =>
  apiFetch<{ vendorOrderId: string; paymentStatus: string; paidAt: string }>(
    `${po(poId)}/vendor-orders/${encodeURIComponent(vendorOrderId)}/dp-payment`,
    send("POST", body),
  );
export const payVendor = (
  poId: string,
  vendorId: string,
  finalProofUrl: string,
) =>
  apiFetch(
    `${po(poId)}/vendor-orders/${encodeURIComponent(vendorId)}/final-payment`,
    send("POST", { finalProofUrl }),
  );

// Pembagian (tahap 5).
const distribution = (poId: string) => `${po(poId)}/distribution`;

export const getDistribution = (poId: string) =>
  apiFetch<Distribution>(distribution(poId));
export const getDistributionDetail = (poId: string, subsectionId: string) =>
  apiFetch<DistributionDetail>(
    `${distribution(poId)}/subsections/${encodeURIComponent(subsectionId)}`,
  );
/** Satu pesanan untuk halaman hasil scan QR pembagian. */
export const getPicOrder = (poId: string, orderId: string) =>
  apiFetch<PicOrderDetail>(`${orders(poId)}/${encodeURIComponent(orderId)}`);
/** Centang klaim anggota (bisa dibatalkan). */
export const setOrderClaim = (
  poId: string,
  orderId: string,
  claimed: boolean,
) =>
  apiFetch<{ claimed: boolean }>(
    `${orders(poId)}/${encodeURIComponent(orderId)}/claim`,
    send("PATCH", { claimed }),
  );
/** File XLSX daftar pengambilan (nama, isi pesanan, status diambil). */
export const distributionExportUrl = (poId: string) =>
  `${distribution(poId)}/export`;
/** PO umum: tandai semua pembeli yang siap diambil sudah mengambil. */
export const claimAllOrders = (poId: string) =>
  apiFetch<{ claimed: boolean; updatedCount: number }>(
    `${distribution(poId)}/claim-all`,
    send("POST"),
  );
/** "Tandai sudah diambil": bidang jadi Selesai. */
export const completeSubsection = (poId: string, subsectionId: string) =>
  apiFetch<{ status: string }>(
    `${distribution(poId)}/subsections/${encodeURIComponent(subsectionId)}/complete`,
    send("PATCH"),
  );

// Halaman HR bidang: akses lewat token unik per bidang, tanpa login.
const hr = (token: string) =>
  `/api/hr/subsections/${encodeURIComponent(token)}`;

export const getHrSubsection = (token: string) =>
  apiFetch<HrSubsection>(hr(token));
export const confirmHrReceipt = (token: string, shortages: Shortage[] = []) =>
  apiFetch<{ receiptStatus: string }>(
    `${hr(token)}/confirm-receipt`,
    send("POST", {
      status: shortages.length ? "SHORTAGE" : "RECEIVED",
      shortages,
    }),
  );
export const hrClaimAll = (token: string) =>
  apiFetch<{ updatedCount: number }>(`${hr(token)}/claim-all`, send("POST"));
export const hrSetClaim = (token: string, orderId: string, claimed: boolean) =>
  apiFetch<{ claimed: boolean }>(
    `${hr(token)}/members/${encodeURIComponent(orderId)}/claim`,
    send("PATCH", { claimed }),
  );

// Keuangan (tahap 6).
export const getFinance = (poId: string) =>
  apiFetch<Finance>(`${po(poId)}/finance`);

/** Laporan keuangan berupa file; satu request, tanpa info progres. */
export async function exportFinanceReport(
  poId: string,
  body: { sections: ReportSection[]; format: ReportFormat },
  signal?: AbortSignal,
) {
  const res = await fetch(`${po(poId)}/finance/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "same-origin",
    signal,
  });
  if (!res.ok) throw new ApiError(res.status, "EXPORT_FAILED", "Export gagal.");
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const fileName =
    /filename="?([^";]+)"?/.exec(disposition)?.[1] ??
    `laporan-keuangan.${body.format === "PDF" ? "pdf" : "xlsx"}`;
  return { blob: await res.blob(), fileName };
}

/**
 * Status PO jadi Selesai; semua halaman PO jadi hanya baca.
 * 409 `PO_COSTS_MISSING` kalau ada barang tanpa modal, 409
 * `COMPLETION_CONFIRMATION_REQUIRED` kalau ada pembayaran belum beres dan belum dikonfirmasi.
 */
export const completePo = (poId: string, confirmOutstandingPayments: boolean) =>
  apiFetch<{ status: PoStatus }>(
    `${po(poId)}/complete`,
    send("POST", { confirmOutstandingPayments }),
  );
/** Ulasan PIC untuk vendor saat menyelesaikan PO; kirim ulang menimpa ulasan sebelumnya. */
export const reviewVendorOrder = (
  poId: string,
  vendorOrderId: string,
  body: { stars: number; review?: string },
) =>
  apiFetch<{ vendorOrderId: string; stars: number; review: string | null }>(
    `${po(poId)}/vendor-orders/${encodeURIComponent(vendorOrderId)}/review`,
    send("POST", body),
  );
/** Salin barang, paket, bidang, dan metode pembayaran ke draf baru (judul & organisasi dari form). */
export const duplicatePo = (poId: string, body: CreatePoBody) =>
  apiFetch<{ newPoId: string }>(`${po(poId)}/duplicate`, send("POST", body));

/** Direktori vendor; dengan PO dan barang ikut status penawaran barang itu. */
export const getVendorDirectory = (
  poId: string | null,
  productId: string | null,
) =>
  apiFetch<VendorDirectory>(
    poId && productId
      ? `/api/vendors/directory?${new URLSearchParams({ po: poId, product: productId })}`
      : "/api/vendors/directory",
  );
export const listVendorReviews = (vendorId: string) =>
  apiFetch<VendorReviews>(
    `/api/vendors/${encodeURIComponent(vendorId)}/reviews`,
  );
/** Permintaan yang masih berjalan ke vendor yang sama dipakai lagi. */
export const requestVendorQuote = (
  poId: string,
  productId: string,
  body: QuoteRequestBody,
) =>
  apiFetch<QuoteRequest>(
    `${po(poId)}/products/${encodeURIComponent(productId)}/quotes`,
    send("POST", body),
  );
/** 409 `INVALID_STATUS` kalau penawaran belum masuk atau sudah berubah. */
export const selectVendorQuote = (
  poId: string,
  productId: string,
  quoteId: string,
) =>
  apiFetch<ProductVendorBody & { poId: string; productId: string }>(
    `${po(poId)}/products/${encodeURIComponent(productId)}/quotes/${encodeURIComponent(quoteId)}/select`,
    send("POST"),
  );
