// Tipe mengikuti response route di `src/app/api/**`.
// Tanggal dikirim sebagai string ISO lewat JSON.

import type { ScheduleEditable } from "@/lib/po-schedule";
import type { Role } from "@/lib/auth-redirect";
import type { VendorProgress } from "@/lib/production-progress";
import type { DirectoryVendor } from "@/lib/vendor-directory";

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
  targetType: PoTargetType;
} & ({ organizationId: string } | { organizationName: string });

export type Schedule = {
  picWhatsapp?: string | null;
  orderDeadline: string | null;
  sizeChangeDeadline: string | null;
  distributionDate: string | null;
  distributionLocation: string | null;
  /** Bagian yang masih boleh diubah; lihat `scheduleEditable`. */
  editable: ScheduleEditable;
};

export type PublishMissingItem =
  | "productsOrPackages"
  | "orderDeadline"
  | "sizeChangeDeadline"
  | "distributionDate"
  | "subsections"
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
  /** Ada pembayaran DP/pelunasan ke vendor Merchee yang belum dikonfirmasi. */
  unconfirmedPayments: { dp: boolean; final: boolean };
};

export type ProductVariant = {
  id: string;
  productId: string;
  typeName: string;
  options: string[];
};

/** GET/POST/PATCH /api/pos/[poId]/products */
export type Product = {
  vendorId?: string | null;
  vendorName?: string | null;
  vendorSource?: string | null;
  costPerPiece?: number;
  sampleStatus?: ProductVendorBody["sampleStatus"];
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

/** GET /api/payment-providers */
export type PaymentProvider = {
  code: PaymentProviderCode;
  name: string;
  type: "BANK" | "EWALLET" | "QRIS";
  logoUrl: string;
};

/** GET/POST/PATCH /api/pos/[poId]/subsections */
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

/** PUT /api/pos/[poId]/products/[productId]/vendor */
export type ProductVendorBody = {
  vendorName: string;
  vendorSource: string;
  costPerPiece: number;
  sampleStatus: "ACCEPTED" | "WAITING";
};

/** PATCH /api/pos/[poId]/schedule */
/** PATCH /api/pos/[poId]/schedule setelah PO dibuka: hanya pembagian. */
export type DistributionBody = {
  distributionDate?: string | null;
  distributionLocation?: string | null;
};

export type ScheduleBody = {
  picWhatsapp?: string | null;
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

/** POST /api/uploads */
export type UploadResult = {
  fileUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
};

export type OrderStatus =
  | "UNPAID"
  | "PENDING_VERIFICATION"
  | "REJECTED"
  | "PAID"
  | "SENT_TO_VENDOR"
  | "IN_PRODUCTION"
  | "READY_FOR_PICKUP"
  | "PICKED_UP";

/** GET /api/pos/[poId]/orders (item). Belum ada `subsectionId` per item. */
export type PicOrder = {
  id: string;
  buyerName: string;
  subsectionName: string;
  /** Mis. "Paket Staff (L pendek) + 1 tumbler" */
  orderSummary: string;
  note?: string;
  totalAmount: number;
  status: OrderStatus;
  proofImageUrl: string | null;
  uploadedAt: string | null;
};

/** GET /api/pos/[poId]/orders/summary */
export type OrdersSummary = {
  counts: {
    ALL: number;
    PENDING_VERIFICATION: number;
    PAID: number;
    UNPAID: number;
  };
  paidPercentage: number;
  subsectionChips: {
    subsectionId: string;
    name: string;
    unpaidCount: number;
    /** 0 belum / 1–3 belum / ≥4 belum */
    badge: "ALL_PAID" | "WARNING" | "DANGER";
  }[];
};

/** GET /api/pos/[poId]/orders/verification-queue (item), urut dari upload terlama. */
export type ProofToReview = {
  id: string;
  buyerName: string;
  subsectionName: string;
  totalAmount: number;
  proofImageUrl: string | null;
  uploadedAt: string | null;
};

/** PATCH /api/pos/[poId]/orders/[orderId]/verify */
export type VerifyOrderBody =
  { action: "APPROVE" } | { action: "REJECT"; rejectionReason: string };

/** GET /api/pos/[poId]/orders/unpaid-reminder */
export type UnpaidReminder = {
  unpaidCount: number;
  unpaidBuyers: {
    id: string;
    name: string;
    subsectionName: string;
    sentAt: string | null;
    state: string | null;
  }[];
};

// Rekap & kirim (tahap 3).

export type RecapVariant = { typeName: string; options: string[] };

/** Satu barang di rekap: total dan jumlah per kombinasi varian. */
export type RecapProduct = {
  vendorId?: string | null;
  productId: string;
  name: string;
  imageUrl: string | null;
  vendorName: string | null;
  vendorSource: string | null;
  totalQty: number;
  /** Urutan jenis dan opsi sesuai yang diisi PIC. */
  variants: RecapVariant[];
  /** Hanya kombinasi yang jumlahnya > 0. Tanpa varian: satu baris `options: {}`. */
  breakdown: { options: Record<string, string>; qty: number }[];
};

/** GET /api/pos/[poId]/recap/by-subsection (item) */
export type RecapSubsection = {
  subsectionId: string | null;
  name: string;
  buyerCount: number;
  packageCount: number;
  products: RecapProduct[];
};

/** GET /api/pos/[poId]/recap/by-buyer (item) */
export type RecapBuyer = {
  orderId: string;
  buyerName: string;
  subsectionName: string;
  status?: OrderStatus;
  items: {
    productId: string;
    productName: string;
    packageName: string | null;
    quantity: number;
    options: Record<string, string>;
  }[];
};

export type VendorBankAccount = {
  providerCode: string;
  accountNumber: string;
  accountName: string;
};

/** GET /api/pos/[poId]/vendor-orders (item): satu vendor di satu PO. */
export type VendorOrder = {
  id: string;
  vendorName: string;
  vendorSource: string | null;
  /**
   * DP_50 = bayar DP sekarang (50%, atau persen dari penawaran vendor Merchee),
   * FULL = bayar penuh, ONLINE_STORE = dicatat sebagai pembelian.
   */
  paymentScheme: "DP_50" | "FULL" | "ONLINE_STORE";
  sendStatus: "NOT_SENT" | "SENT";
  sentAt: string | null;
  paymentStatus: "UNPAID" | "DP_PAID" | "PAID";
  /**
   * Form bayar DP/penuh terbuka: belum dikirim (pesanan terkirim bersama
   * buktinya), belum dibayar, atau vendor bilang belum masuk.
   */
  payable: boolean;
  /** Progres di portal vendor Merchee; null untuk vendor manual. */
  progress: VendorProgress | null;
  bankAccount: VendorBankAccount | null;
  items: {
    productId: string | null;
    productName: string;
    qty: number;
    costPerPiece: number;
    subtotal: number;
  }[];
  totalCost: number;
  /** DP_50: `dpPercent`% dari total; FULL/ONLINE_STORE: total. */
  payNowAmount: number;
  /** Persen DP untuk label; 100 untuk bayar penuh. */
  dpPercent: number;
  /**
   * Rincian DP per barang (subtotal × persen DP barang); hanya kalau persen DP
   * barangnya berbeda, mis. Kaos 30% + Topi 50% = DP 37%.
   */
  dpBreakdown:
    | {
        productName: string;
        subtotal: number;
        percent: number;
        amount: number;
      }[]
    | null;
  /** Vendor punya akun Merchee: pesanan masuk ke portal vendornya. */
  vendorAccount: boolean;
  /** WhatsApp vendor untuk "Chat vendor". */
  whatsapp: string | null;
  /** Barang yang dipesan di bawah minimal order penawaran vendor Merchee. */
  belowMinimum: { productName: string; qty: number; minimum: number }[];
  proofUrl: string | null;
  finalProofUrl?: string | null;
  /** PIC sudah memberi ulasan untuk vendor ini (diisi saat atau setelah PO selesai). */
  reviewed: boolean;
};

export type ArrivalInput = {
  productId: string;
  variantKey: string;
  receivedQty: number;
  shortages: { subsectionId: string; missingQty: number; note?: string }[];
};

export type Production = {
  productionStartedAt: string | null;
  estimatedArrivalDate: string | null;
  allVendorsSent: boolean;
  vendorOrders: VendorOrder[];
  arrivalChecklist: ArrivalRow[];
};

export type ArrivalRow = Omit<ArrivalInput, "receivedQty"> & {
  name: string;
  options: Record<string, string>;
  variants: { typeName: string; options: string[] }[];
  promisedQty: number;
  receivedQty: number | null;
  recordedAt: string | null;
  subsections: { id: string; name: string; orderedQty: number }[];
};

/** POST /api/pos/[poId]/vendor-orders/[vendorOrderId]/send */
/** Kirim pesanan dari Rekap; toko online wajib menyertakan struk (`proofUrl`). */
export type SendVendorOrderBody = {
  proofUrl?: string;
};

/** Bayar DP / penuh setelah vendor menerima pesanan. */
export type PayVendorDpBody = {
  proofUrl: string;
};

// Pembagian (tahap 5) dan halaman HR bidang.

export type Shortage = {
  productId?: string;
  productName: string;
  missingQty: number;
  note?: string;
};
export type DistributionStatus = "READY" | "SHORTAGE" | "COMPLETED";

/** GET /api/pos/[poId]/distribution */
export type Distribution = {
  completedSubsections: number;
  totalSubsections: number;
  claimedMembers: number;
  totalMembers: number;
  subsections: {
    id: string;
    name: string;
    hrName: string;
    hrWhatsapp: string;
    /** Untuk link halaman HR (`/hr/{token}`). */
    hrAccessToken: string | null;
    status: DistributionStatus;
    shortageCount: number;
    shortages: Shortage[];
    claimedCount: number;
    totalCount: number;
  }[];
  /** Hanya PO umum: semua pembeli, diambil sendiri tanpa bidang. */
  members?: DistributionMember[];
};
export type DistributionSubsection = Distribution["subsections"][number];

export type DistributionMember = {
  claimable: boolean;
  orderId: string;
  buyerName: string;
  /** Mis. "Kaos L · lengan pendek + tumbler" */
  packageSummary: string;
  claimed: boolean;
};

type PicOrderItem = {
  id: string;
  name: string;
  quantity: number;
  options: string[];
  amount?: number;
};

/** GET /api/pos/[poId]/orders/[orderId]: hasil scan QR pembagian. */
export type PicOrderDetail = {
  id: string;
  buyerName: string;
  status: OrderStatus;
  claimedAt: string | null;
  paidAt: string | null;
  totalAmount: number;
  packages: {
    id: string;
    name: string;
    amount: number;
    items: PicOrderItem[];
  }[];
  standalone: PicOrderItem[];
};

/** GET /api/pos/[poId]/distribution/subsections/[subsectionId] */
export type DistributionDetail = {
  subsectionId: string;
  name: string;
  hrName: string;
  hrWhatsapp: string;
  shortages: Shortage[];
  members: DistributionMember[];
};

/** GET /api/hr/subsections/[accessToken] */
export type HrSubsection = {
  shortageCount: number;
  organizationName: string | null;
  poTitle: string;
  subsectionName: string;
  picName: string;
  picWhatsapp: string;
  distributionDate: string | null;
  distributionLocation: string | null;
  receivedConfirmed: boolean;
  shortages: Shortage[];
  packageCount: number;
  /** Jumlah per barang yang harus diterima HR. */
  products: { id: string; name: string; qty: number }[];
  members: DistributionMember[];
};

// Keuangan (tahap 6).

/** GET /api/pos/[poId]/finance */
export type Finance = {
  /** Pesanan Lunas × harga jual. */
  totalCashIn: number;
  /** Jumlah di rekap × modal per pcs; `null` selama ada barang tanpa modal. */
  totalCashOut: number | null;
  /** Uang masuk − bayar vendor; `null` selama ada barang tanpa modal. */
  netProfit: number | null;
  totalOrders: number;
  totalSubsections: number;
  cashInDetails: {
    itemName: string;
    soldQty: number;
    unitPrice: number;
    total: number;
  }[];
  cashOutDetails: {
    vendorOrderId: string | null;
    vendorName: string;
    itemsSummary: string;
    total: number;
    /** `UNRECORDED` = belum ada catatan kirim/bayar ke vendor ini (belum dikirim dari Rekap). */
    status: VendorOrder["paymentStatus"] | "UNRECORDED";
    proofUrl: string | null;
  }[];
  /** Barang yang modal per pcs-nya belum diisi; PO belum bisa diselesaikan. */
  missingCosts: { productId: string; name: string }[];
  /** Pembayaran yang belum beres; menyelesaikan PO perlu konfirmasi. */
  outstandingPayments: {
    buyers: { unpaid: number; pendingVerification: number; rejected: number };
    vendors: {
      id: string;
      vendorName: string;
      paymentStatus: VendorOrder["paymentStatus"];
    }[];
    missingVendors: string[];
  };
};

export type ReportSection =
  "SUMMARY" | "CASH_IN" | "VENDOR_PAYMENTS" | "ALL_ORDERS";
export type ReportFormat = "XLSX" | "PDF";

/** GET /api/vendors/directory; `context` terisi kalau dibuka dari barang PO. */
export type VendorDirectory = {
  context: {
    poId: string;
    poTitle: string;
    poStatus: PoStatus;
    productId: string;
    productName: string;
    distributionDate: string | null;
    /** PO sudah ditutup tapi vendor barang ini menolak: boleh pilih vendor lain. */
    vendorRejected: boolean;
  } | null;
  vendors: DirectoryVendor[];
};

/** GET /api/vendors/[vendorId]/reviews */
export type VendorReviews = {
  name: string;
  reviews: {
    id: string;
    stars: number;
    review: string | null;
    createdAt: string;
    poTitle: string;
  }[];
};

/** POST /api/pos/[poId]/products/[productId]/quotes */
export type QuoteRequestBody = {
  vendorId: string;
  quantity: number;
  /** "YYYY-MM-DD" */
  dueDate: string;
  /** Jenis barang di Ketersediaan vendor yang dipilih di Cari vendor. */
  item?: string;
};
