import { createHash } from "node:crypto";
import { Prisma, type OrderStatus } from "@prisma/client";
import { fail } from "@/lib/api-stub";
import { isRecord } from "@/lib/buyer-variants";
import { prisma } from "@/lib/prisma";

export const paidStatuses: OrderStatus[] = [
  "PAID",
  "SENT_TO_VENDOR",
  "IN_PRODUCTION",
  "READY_FOR_PICKUP",
  "PICKED_UP",
];

export const invalidStage = () =>
  fail("Tahap PO belum sesuai untuk tindakan ini.", 409, "INVALID_STATUS");

export function optionsOf(value: unknown): Record<string, string> {
  return isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      )
    : {};
}

export function variantKey(value: unknown) {
  const options = optionsOf(value);
  return (
    "json:" +
    JSON.stringify(
      Object.keys(options)
        .sort()
        .map((name) => [name, options[name]]),
    )
  );
}

export async function getWorkflowOrders(
  tx: Prisma.TransactionClient,
  poId: string,
) {
  return tx.order.findMany({
    where: { poId },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
    include: {
      subsection: true,
      items: {
        where: { product: { poId } },
        include: {
          package: true,
          product: {
            include: { vendor: true, variants: { orderBy: { id: "asc" } } },
          },
        },
        orderBy: { id: "asc" },
      },
    },
  });
}

export type WorkflowOrder = Awaited<
  ReturnType<typeof getWorkflowOrders>
>[number];
type Line = WorkflowOrder["items"][number];

export function summarizeProducts(lines: Line[]) {
  const products = new Map<
    string,
    {
      productId: string;
      name: string;
      imageUrl: string | null;
      vendorName: string | null;
      vendorId: string | null;
      vendorSource: string | null;
      totalQty: number;
      variants: { typeName: string; options: string[] }[];
      rows: Map<string, { options: Record<string, string>; qty: number }>;
    }
  >();
  for (const line of lines) {
    const p = line.product;
    const product = products.get(p.id) ?? {
      productId: p.id,
      name: p.name,
      imageUrl: p.imageUrl,
      vendorId: p.vendorId,
      vendorName: p.vendor?.name ?? p.vendorName,
      vendorSource: p.vendorSource ?? p.vendor?.category ?? null,
      totalQty: 0,
      variants: p.variants.map(({ typeName, options }) => ({
        typeName,
        options,
      })),
      rows: new Map(),
    };
    const key = variantKey(line.selectedOptions);
    const row = product.rows.get(key) ?? {
      options: optionsOf(line.selectedOptions),
      qty: 0,
    };
    row.qty += line.quantity;
    product.rows.set(key, row);
    product.totalQty += line.quantity;
    products.set(p.id, product);
  }
  return [...products.values()]
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "id") ||
        a.productId.localeCompare(b.productId),
    )
    .map(({ rows, ...product }) => ({
      ...product,
      breakdown: [...rows]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, row]) => row),
    }));
}

export function packageCount(order: WorkflowOrder) {
  return new Set(
    order.items.flatMap(({ packageId }) => (packageId ? [packageId] : [])),
  ).size;
}

export function summarizeBuyers(orders: WorkflowOrder[]) {
  return orders.map((order) => ({
    orderId: order.id,
    buyerName: order.fullName,
    subsectionName:
      order.subsection?.poId === order.poId
        ? order.subsection.name
        : "Tanpa bidang",
    totalAmount: order.totalAmount,
    status: order.status,
    items: order.items.map((item) => ({
      productId: item.product.id,
      productName: item.product.name,
      packageName: item.package?.name ?? null,
      quantity: item.quantity,
      options: optionsOf(item.selectedOptions),
    })),
  }));
}

export function summarizeSubsections(
  orders: WorkflowOrder[],
  subsections: { id: string; name: string }[],
) {
  const members = new Map<string | null, WorkflowOrder[]>(
    subsections.map(({ id }) => [id, []]),
  );
  for (const order of orders) {
    const key =
      order.subsectionId && members.has(order.subsectionId)
        ? order.subsectionId
        : null;
    const group = members.get(key) ?? [];
    group.push(order);
    members.set(key, group);
  }
  const names = new Map(subsections.map(({ id, name }) => [id, name]));
  return [...members].map(([subsectionId, group]) => ({
    subsectionId,
    name: subsectionId ? names.get(subsectionId)! : "Tanpa bidang",
    buyerCount: group.length,
    packageCount: group.reduce((sum, order) => sum + packageCount(order), 0),
    products: summarizeProducts(group.flatMap(({ items }) => items)),
  }));
}

export function vendorKey(
  vendorId: string | null,
  name: string | null,
  source: string | null,
) {
  return vendorId
    ? JSON.stringify(["id", vendorId])
    : JSON.stringify([
        "manual",
        name?.trim().toLowerCase(),
        source?.trim().toLowerCase(),
      ]);
}

export function vendorOrderId(poId: string, key: string) {
  return (
    "vo_" +
    createHash("sha256")
      .update(JSON.stringify([poId, key]))
      .digest("hex")
      .slice(0, 32)
  );
}

export async function moveOrders(
  tx: Prisma.TransactionClient,
  poId: string,
  from: OrderStatus[],
  status: OrderStatus,
  at: Date,
) {
  const orders = await tx.order.updateManyAndReturn({
    where: { poId, status: { in: from } },
    data: { status },
    select: { id: true },
  });
  if (orders.length)
    await tx.orderStatusHistory.createMany({
      data: orders.map(({ id }) => ({ orderId: id, status, createdAt: at })),
    });
  return orders.map(({ id }) => id);
}

export function originAllowed(req: Request) {
  const origin = req.headers.get("origin");
  return (
    !origin || origin === new URL(process.env.BETTER_AUTH_URL || req.url).origin
  );
}

export const requireSameOrigin = (req: Request) =>
  originAllowed(req)
    ? null
    : fail("Permintaan tidak diizinkan.", 403, "FORBIDDEN");

export async function readRecap(poId: string) {
  return prisma.$transaction(
    async (tx) => {
      const [orders, subsections] = await Promise.all([
        getWorkflowOrders(tx, poId),
        tx.subsection.findMany({
          where: { poId },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
      ]);
      return { orders, subsections };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
