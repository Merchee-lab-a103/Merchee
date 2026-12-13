import type { Prisma } from "@prisma/client";

import {
  isRecord,
  validateVariantOptions,
  variantSelectionKey,
} from "@/lib/buyer-variants";
import { prisma } from "@/lib/prisma";

const buyerProduct = {
  id: true,
  name: true,
  price: true,
  imageUrl: true,
  variants: {
    select: { id: true, typeName: true, options: true },
    orderBy: { id: "asc" },
  },
} satisfies Prisma.ProductSelect;

export type BuyerProduct = Prisma.ProductGetPayload<{
  select: typeof buyerProduct;
}>;

export async function getBuyerCatalog(
  slug: string,
  db: Prisma.TransactionClient = prisma,
) {
  const po = await db.preOrder.findUnique({
    where: { publicSlug: slug, status: { not: "DRAFT" } },
    select: {
      id: true,
      publicSlug: true,
      title: true,
      targetType: true,
      status: true,
      orderDeadline: true,
      closedAt: true,
      organization: { select: { name: true } },
      subsections: {
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      },
      products: {
        select: buyerProduct,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
      packages: {
        where: {
          items: { some: {}, every: { product: { po: { publicSlug: slug } } } },
        },
        select: {
          id: true,
          name: true,
          packagePrice: true,
          imageUrl: true,
          items: {
            select: {
              id: true,
              quantity: true,
              product: { select: buyerProduct },
            },
            orderBy: { id: "asc" },
          },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
  });

  if (!po) return null;

  const open =
    po.status === "OPEN" &&
    po.orderDeadline !== null &&
    po.orderDeadline.getTime() > Date.now();
  return {
    ...po,
    orderDeadline: po.orderDeadline?.toISOString() ?? null,
    closedAt: po.closedAt?.toISOString() ?? null,
    open,
    packages: po.packages.map((pkg) => ({
      ...pkg,
      selectable: pkg.items.every(
        ({ quantity, product }) => quantity === 1 || !product.variants.length,
      ),
    })),
  };
}

export type BuyerCatalog = NonNullable<
  Awaited<ReturnType<typeof getBuyerCatalog>>
>;

const buyerOrder = {
  id: true,
  fullName: true,
  totalAmount: true,
  status: true,
  paymentMethodId: true,
  proofUploadedAt: true,
  rejectionReason: true,
  createdAt: true,
  po: {
    select: {
      title: true,
      orderDeadline: true,
    },
  },
  subsection: { select: { name: true } },
  items: {
    select: {
      id: true,
      quantity: true,
      unitPriceSnapshot: true,
      selectedOptions: true,
      product: {
        select: {
          name: true,
          variants: {
            select: { typeName: true },
            orderBy: { id: "asc" },
          },
        },
      },
      package: { select: { id: true, name: true, packagePrice: true } },
    },
    orderBy: { id: "asc" },
  },
  statusHistory: {
    select: { status: true, createdAt: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.OrderSelect;

export function getBuyerOrder(slug: string, buyerId: string) {
  return prisma.order.findFirst({
    where: { buyerId, po: { publicSlug: slug } },
    select: buyerOrder,
  });
}

/** Semua pesanan pembeli di semua PO, terbaru dulu, untuk halaman "Pesanan saya". */
export function listBuyerOrders(buyerId: string) {
  return prisma.order.findMany({
    where: { buyerId },
    select: {
      id: true,
      totalAmount: true,
      status: true,
      createdAt: true,
      claimedAt: true,
      subsectionId: true,
      po: {
        select: {
          publicSlug: true,
          title: true,
          orderDeadline: true,
          distributionDate: true,
          estimatedArrivalDate: true,
          status: true,
          sizeChangeDeadline: true,
          organization: { select: { name: true } },
        },
      },
      items: {
        select: {
          id: true,
          quantity: true,
          selectedOptions: true,
          product: {
            select: {
              name: true,
              variants: {
                select: { typeName: true, options: true },
                orderBy: { id: "asc" },
              },
            },
          },
          package: { select: { id: true, name: true } },
        },
        orderBy: { id: "asc" },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export type BuyerOrderListItem = Awaited<
  ReturnType<typeof listBuyerOrders>
>[number];

export async function getBuyerOrderDetails(slug: string, buyerId: string) {
  const order = await prisma.order.findFirst({
    where: { buyerId, po: { publicSlug: slug } },
    select: {
      ...buyerOrder,
      claimedAt: true,
      optionsUpdatedAt: true,
      po: {
        select: {
          ...buyerOrder.po.select,
          id: true,
          status: true,
          targetType: true,
          sizeChangeDeadline: true,
          distributionDate: true,
          distributionLocation: true,
          estimatedArrivalDate: true,
        },
      },
      subsection: {
        select: {
          ...buyerOrder.subsection.select,
          poId: true,
          hrName: true,
          hrWhatsapp: true,
        },
      },
      items: {
        ...buyerOrder.items,
        select: {
          ...buyerOrder.items.select,
          product: {
            select: {
              ...buyerOrder.items.select.product.select,
              vendorId: true,
              variants: {
                ...buyerOrder.items.select.product.select.variants,
                select: { id: true, typeName: true, options: true },
              },
            },
          },
        },
      },
    },
  });
  if (!order) return null;

  const vendorId = order.items[0]?.product.vendorId;
  let estimatedArrivalDate =
    order.status === "IN_PRODUCTION" ? order.po.estimatedArrivalDate : null;
  if (
    !estimatedArrivalDate &&
    order.status === "IN_PRODUCTION" &&
    vendorId &&
    order.items.every(({ product }) => product.vendorId === vendorId)
  ) {
    const vendorOrders = await prisma.vendorOrder.findMany({
      where: { poId: order.po.id, vendorId, sendStatus: "SENT" },
      select: { estimatedArrivalDate: true },
      take: 2,
    });
    if (vendorOrders.length === 1)
      estimatedArrivalDate = vendorOrders[0].estimatedArrivalDate;
  }

  return {
    ...order,
    subsection:
      order.subsection?.poId === order.po.id ? order.subsection : null,
    estimatedArrivalDate,
  };
}

export function validateBuyerOrder(catalog: BuyerCatalog, body: unknown) {
  if (
    !isRecord(body) ||
    typeof body.fullName !== "string" ||
    !body.fullName.trim()
  ) {
    return { error: "Isi nama lengkap kamu.", code: "INVALID_NAME" } as const;
  }
  // PO umum tidak punya bidang; bidang yang ikut terkirim diabaikan.
  const subsection =
    catalog.targetType === "GENERAL"
      ? null
      : catalog.subsections.find(({ id }) => id === body.subsectionId);
  if (catalog.targetType !== "GENERAL" && !subsection)
    return { error: "Pilih bidang kamu.", code: "INVALID_SUBSECTION" } as const;

  const invalidItems = {
    error: "Periksa kembali barang dan jumlah yang kamu pilih.",
    code: "INVALID_ITEMS",
  } as const;
  const invalidVariants = {
    error: "Pilih semua varian yang tersedia untuk barang kamu.",
    code: "INVALID_VARIANTS",
  } as const;
  if (!Array.isArray(body.items)) return invalidItems;

  let totalAmount = 0;
  const items: Prisma.OrderItemUncheckedCreateWithoutOrderInput[] = [];
  if (body.package !== null && body.package !== undefined) {
    const selection = body.package;
    if (
      !isRecord(selection) ||
      Object.keys(selection).length !== 2 ||
      !isRecord(selection.options)
    )
      return invalidItems;
    const pkg = catalog.packages.find(({ id }) => id === selection.id);
    if (
      !pkg?.selectable ||
      Object.keys(selection.options).length !== pkg.items.length
    )
      return invalidItems;

    for (const { id, quantity, product } of pkg.items) {
      const options = validateVariantOptions(
        product.variants,
        selection.options[id],
      );
      if (!options) return invalidVariants;
      items.push({
        productId: product.id,
        packageId: pkg.id,
        quantity,
        unitPriceSnapshot: product.price,
        selectedOptions: options,
      });
    }
    // The bundle charge lives in the order total. Component snapshots preserve
    // standalone catalog prices until finance defines a package allocation.
    totalAmount = pkg.packagePrice;
  }

  const standalone = new Map<
    string,
    Prisma.OrderItemUncheckedCreateWithoutOrderInput & { quantity: number }
  >();
  for (const line of body.items) {
    if (!isRecord(line)) return invalidItems;
    const { productId, quantity, options } = line;
    if (
      typeof productId !== "string" ||
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 2_147_483_647
    )
      return invalidItems;
    const product = catalog.products.find(({ id }) => id === productId);
    if (!product) return invalidItems;

    const variants = validateVariantOptions(product.variants, options);
    if (!variants) return invalidVariants;
    const key = variantSelectionKey(productId, variants);
    const combinedQuantity = (standalone.get(key)?.quantity ?? 0) + quantity;
    if (combinedQuantity > 2_147_483_647) return invalidItems;
    totalAmount += product.price * quantity;
    standalone.set(key, {
      productId,
      quantity: combinedQuantity,
      unitPriceSnapshot: product.price,
      selectedOptions: variants,
    });
  }
  if (
    (!items.length && !standalone.size) ||
    !Number.isSafeInteger(totalAmount) ||
    totalAmount < 1 ||
    totalAmount > 2_147_483_647
  ) {
    return invalidItems;
  }

  return {
    fullName: body.fullName.trim(),
    subsectionId: subsection?.id ?? null,
    items: [...items, ...standalone.values()],
    totalAmount,
  };
}
