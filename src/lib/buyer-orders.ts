import type { Prisma } from "@prisma/client";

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

export async function getBuyerOrderDetails(slug: string, buyerId: string) {
  const order = await prisma.order.findFirst({
    where: { buyerId, po: { publicSlug: slug } },
    select: {
      ...buyerOrder,
      claimedAt: true,
      po: {
        select: {
          ...buyerOrder.po.select,
          id: true,
          distributionDate: true,
          distributionLocation: true,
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
            },
          },
        },
      },
    },
  });
  if (!order) return null;

  const vendorId = order.items[0]?.product.vendorId;
  let estimatedArrivalDate: Date | null = null;
  if (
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function selectedOptions(product: BuyerProduct, options: unknown) {
  if (
    !isRecord(options) ||
    Object.keys(options).length !== product.variants.length
  )
    return null;

  const entries: [string, string][] = [];
  for (const { typeName, options: allowed } of product.variants) {
    const value = options[typeName];
    if (
      !Object.hasOwn(options, typeName) ||
      typeof value !== "string" ||
      !allowed.includes(value)
    )
      return null;
    entries.push([typeName, value]);
  }
  return Object.fromEntries(entries);
}

export function validateBuyerOrder(catalog: BuyerCatalog, body: unknown) {
  if (
    !isRecord(body) ||
    typeof body.fullName !== "string" ||
    !body.fullName.trim()
  ) {
    return { error: "Isi nama lengkap kamu.", code: "INVALID_NAME" } as const;
  }
  const subsection = catalog.subsections.find(
    ({ id }) => id === body.subsectionId,
  );
  if (!subsection)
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
      const options = selectedOptions(product, selection.options[id]);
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

  const standaloneIds = new Set<string>();
  for (const line of body.items) {
    if (!isRecord(line)) return invalidItems;
    const { productId, quantity, options } = line;
    if (
      typeof productId !== "string" ||
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 2_147_483_647 ||
      standaloneIds.has(productId)
    )
      return invalidItems;
    const product = catalog.products.find(({ id }) => id === productId);
    if (!product) return invalidItems;

    const variants = selectedOptions(product, options);
    if (!variants) return invalidVariants;
    standaloneIds.add(productId);
    totalAmount += product.price * quantity;
    items.push({
      productId,
      quantity,
      unitPriceSnapshot: product.price,
      selectedOptions: variants,
    });
  }

  if (
    !items.length ||
    !Number.isSafeInteger(totalAmount) ||
    totalAmount < 1 ||
    totalAmount > 2_147_483_647
  ) {
    return invalidItems;
  }

  return {
    fullName: body.fullName.trim(),
    subsectionId: subsection.id,
    items,
    totalAmount,
  };
}
