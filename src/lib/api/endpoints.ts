// Satu fungsi per endpoint yang dipakai Epic 02 (lihat docs/api-map.md).

import { apiFetch } from "./client";
import type {
  CreatePoBody,
  Me,
  Organization,
  Package,
  PackageBody,
  PaymentMethod,
  PaymentMethodBody,
  PaymentProvider,
  PoDetail,
  PoListItem,
  PreOrder,
  Product,
  ProductBody,
  ProductVendorBody,
  PublishResult,
  Schedule,
  ScheduleBody,
  Subsection,
  SubsectionBody,
  UploadResult,
} from "./types";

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
/** 409 `PRODUCT_IN_PACKAGE` bila barang ada di paket; ulangi dengan `force` setelah konfirmasi. */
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

export const updateSchedule = (poId: string, body: ScheduleBody) =>
  apiFetch<Schedule & { poId: string }>(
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
export const listPaymentProviders = () =>
  apiFetch<PaymentProvider[]>("/api/payment-providers");

/** 409 `PUBLISH_NOT_READY` membawa `details.missingItems`. */
export const publishPo = (poId: string) =>
  apiFetch<PublishResult>(`${po(poId)}/publish`, send("POST"));

export function uploadFile(file: File) {
  const body = new FormData();
  body.append("file", file);
  return apiFetch<UploadResult>("/api/uploads", { method: "POST", body });
}
