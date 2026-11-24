// Tipe mengikuti response route di `src/app/api/**` (lihat docs/api-map.md).
// Tanggal dikirim sebagai string ISO lewat JSON.

import type { Role } from "@/lib/auth-redirect";

export type PoStatus = "DRAFT" | "OPEN" | "CLOSED" | "COMPLETED";
export type PoTargetType = "STAFF" | "GENERAL";
export type PaymentProviderCode =
  "BCA" | "MANDIRI" | "BNI" | "BRI" | "GOPAY" | "OVO" | "DANA" | "QRIS";

/** GET /api/me */
export type Me = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  roles: Role[];
  organizations: { id: string; name: string }[];
};

/** GET /api/pos (item) */
export type PoListItem = {
  id: string;
  organizationId: string;
  organizationName: string;
  title: string;
  targetType: PoTargetType;
  status: PoStatus;
  currentStep: number;
  orderDeadline: string | null;
  publicSlug: string;
  stats: { totalOrders: number; productCount: number; packageCount: number };
};

/** Baris PreOrder mentah dari Prisma (POST /api/pos, PATCH /api/pos/[poId]). */
export type PreOrder = {
  id: string;
  organizationId: string;
  picId: string;
  title: string;
  publicSlug: string;
  targetType: PoTargetType;
  status: PoStatus;
  currentStep: number;
  orderDeadline: string | null;
  sizeChangeDeadline: string | null;
  distributionDate: string | null;
  distributionLocation: string | null;
  publishedAt: string | null;
  closedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Organization = {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
};

export type CreatePoBody = {
  title: string;
  targetType: "STAFF";
} & ({ organizationId: string } | { organizationName: string });

export type Schedule = {
  orderDeadline: string | null;
  sizeChangeDeadline: string | null;
  distributionDate: string | null;
  distributionLocation: string | null;
};

export type PublishMissingItem =
  | "productsOrPackages"
  | "orderDeadline"
  | "sizeChangeDeadline"
  | "paymentMethods";

/** GET /api/pos/[poId] */
export type PoDetail = PreOrder & {
  organization: Organization;
  paymentMethods: PaymentMethod[];
  schedule: Schedule;
  catalogSummary: { productCount: number; packageCount: number };
  publishReadiness: {
    hasProductsOrPackages: boolean;
    hasSchedule: boolean;
    hasPaymentMethods: boolean;
    missingItems: PublishMissingItem[];
  };
};

export type ProductVariant = {
  id: string;
  productId: string;
  typeName: string;
  options: string[];
};

/** GET/POST/PATCH /api/pos/[poId]/products */
export type Product = {
  id: string;
  poId: string;
  name: string;
  price: number;
  imageUrl: string | null;
  designFileUrl: string | null;
  designFileName: string | null;
  designFileSize: number | null;
  variants: ProductVariant[];
};

export type ProductBody = {
  name: string;
  price: number;
  imageUrl?: string | null;
  designFileUrl?: string | null;
  designFileName?: string | null;
  designFileSize?: number | null;
  /** Saat PATCH, mengganti seluruh varian. */
  variants?: { typeName: string; options: string[] }[];
};

/** GET/POST/PATCH /api/pos/[poId]/packages */
export type Package = {
  id: string;
  poId: string;
  name: string;
  packagePrice: number;
  imageUrl: string | null;
  items: {
    id: string;
    productId: string;
    quantity: number;
    product: Product;
  }[];
  originalPrice: number;
  savings: number;
};

export type PackageBody = {
  name: string;
  packagePrice: number;
  imageUrl?: string | null;
  /** Saat PATCH, mengganti seluruh isi paket. */
  items: { productId: string; quantity: number }[];
};

/** GET/POST/PATCH /api/pos/[poId]/payment-methods */
export type PaymentMethod = {
  id: string;
  poId: string;
  providerCode: PaymentProviderCode;
  accountNumber: string;
  accountName: string;
  qrUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PaymentMethodBody = {
  providerCode: PaymentProviderCode;
  accountNumber: string;
  accountName: string;
  qrUrl?: string | null;
};

/** GET /api/payment-providers (stub statis) */
export type PaymentProvider = {
  code: PaymentProviderCode;
  name: string;
  type: "BANK" | "EWALLET" | "QRIS";
  logoUrl: string;
};

/** GET/POST/PATCH /api/pos/[poId]/subsections (stub, tidak tersimpan) */
export type Subsection = {
  id: string;
  poId: string;
  name: string;
  hrName: string;
  hrWhatsapp: string;
  hrAccessToken: string;
};

export type SubsectionBody = {
  name: string;
  hrName: string;
  hrWhatsapp: string;
};

/** PUT /api/pos/[poId]/products/[productId]/vendor (stub, tidak tersimpan) */
export type ProductVendorBody = {
  vendorName: string;
  vendorSource: string;
  costPerPiece: number;
  sampleStatus: "ACCEPTED" | "WAITING";
};

/** PATCH /api/pos/[poId]/schedule */
export type ScheduleBody = {
  orderDeadline: string;
  sizeChangeDeadline: string;
  distributionDate?: string | null;
  distributionLocation?: string | null;
};

/** POST /api/pos/[poId]/publish */
export type PublishResult = {
  id: string;
  status: PoStatus;
  publicSlug: string;
  publicUrl: string;
};

/** POST /api/uploads (stub, URL palsu) */
export type UploadResult = {
  fileUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
};
