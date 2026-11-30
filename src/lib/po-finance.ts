import type { Prisma } from "@prisma/client";
import { paidStatuses, vendorKey } from "@/lib/po-workflow";

export async function getPoFinance(tx: Prisma.TransactionClient, poId: string) {
  const [orders, totalSubsections, vendorOrders] = await Promise.all([
    tx.order.findMany({
      where: { poId },
      select: {
        totalAmount: true,
        status: true,
        items: {
          where: { product: { poId } },
          select: {
            quantity: true,
            unitPriceSnapshot: true,
            package: { select: { id: true, name: true } },
            product: {
              select: {
                id: true,
                name: true,
                costPerPiece: true,
                vendorId: true,
                vendorName: true,
                vendorSource: true,
                vendor: { select: { name: true, category: true } },
              },
            },
          },
        },
      },
    }),
    tx.subsection.count({ where: { poId } }),
    tx.vendorOrder.findMany({
      where: { poId },
      select: {
        id: true,
        vendorId: true,
        vendorName: true,
        vendorKey: true,
        paymentStatus: true,
        dpProofUrl: true,
        finalProofUrl: true,
      },
      orderBy: { id: "asc" },
    }),
  ]);

  const income = new Map<
    string,
    { itemName: string; soldQty: number; unitPrice: number; total: number }
  >();
  const vendors = new Map<
    string,
    {
      vendorId: string | null;
      vendorName: string | null;
      items: Map<string, { name: string; quantity: number }>;
      total: number;
    }
  >();
  const missingCosts = new Map<string, { productId: string; name: string }>();
  const buyerPayments = { unpaid: 0, pendingVerification: 0, rejected: 0 };
  let totalCashIn = 0;

  function addIncome(
    id: string,
    itemName: string,
    unitPrice: number,
    soldQty: number,
  ) {
    const key = JSON.stringify([id, unitPrice]);
    const row = income.get(key) ?? {
      itemName,
      soldQty: 0,
      unitPrice,
      total: 0,
    };
    row.soldQty += soldQty;
    row.total += unitPrice * soldQty;
    income.set(key, row);
  }

  for (const order of orders) {
    const paid = paidStatuses.includes(order.status);
    if (paid) totalCashIn += order.totalAmount;
    else if (order.status === "UNPAID") buyerPayments.unpaid++;
    else if (order.status === "PENDING_VERIFICATION")
      buyerPayments.pendingVerification++;
    else if (order.status === "REJECTED") buyerPayments.rejected++;

    let standaloneAmount = 0;
    const packages = new Map<string, string>();
    for (const item of order.items) {
      const { product, quantity } = item;
      if (paid && item.package)
        packages.set(item.package.id, item.package.name);
      else if (paid) {
        addIncome(product.id, product.name, item.unitPriceSnapshot, quantity);
        standaloneAmount += item.unitPriceSnapshot * quantity;
      }

      if (product.costPerPiece <= 0)
        missingCosts.set(product.id, {
          productId: product.id,
          name: product.name,
        });

      const vendorName =
        (product.vendor?.name ?? product.vendorName)?.trim() || null;
      const key = vendorKey(
        product.vendorId,
        vendorName,
        product.vendorSource ?? product.vendor?.category ?? null,
      );
      const vendor = vendors.get(key) ?? {
        vendorName,
        vendorId: product.vendorId,
        items: new Map(),
        total: 0,
      };
      const line = vendor.items.get(product.id) ?? {
        name: product.name,
        quantity: 0,
      };
      line.quantity += quantity;
      vendor.items.set(product.id, line);
      vendor.total += product.costPerPiece * quantity;
      vendors.set(key, vendor);
    }
    if (paid) {
      // Checkout stores the package charge in the order total and keeps standalone prices on its components.
      const remainder = order.totalAmount - standaloneAmount;
      const [pkg] = packages;
      if (packages.size === 1) addIncome(pkg[0], pkg[1], remainder, 1);
      else if (remainder !== 0)
        addIncome("adjustment", "Penyesuaian pesanan", remainder, 1);
    }
  }

  const missingVendorPayments: string[] = [];
  const cashOutDetails = Array.from(vendors, ([key, vendor]) => {
    const matches = vendorOrders.filter((order) =>
      order.vendorKey
        ? order.vendorKey === key
        : vendor.vendorId
          ? order.vendorId === vendor.vendorId
          : vendor.vendorName !== null &&
            order.vendorName.trim().toLowerCase() ===
              vendor.vendorName.toLowerCase() &&
            [...vendors.values()].filter(
              (other) =>
                !other.vendorId &&
                other.vendorName?.toLowerCase() ===
                  vendor.vendorName?.toLowerCase(),
            ).length === 1,
    );
    const vendorName = vendor.vendorName ?? "Vendor belum diisi";
    if (!matches.length) missingVendorPayments.push(vendorName);
    const payment = matches.length === 1 ? matches[0] : undefined;
    return {
      vendorOrderId: payment?.id ?? null,
      vendorName,
      itemsSummary: Array.from(
        vendor.items.values(),
        ({ name, quantity }) => `${quantity} ${name}`,
      )
        .sort()
        .join(", "),
      total: vendor.total,
      status:
        matches.find(({ paymentStatus }) => paymentStatus !== "PAID")
          ?.paymentStatus ?? (matches.length ? "PAID" : "UNRECORDED"),
      proofUrl: payment?.finalProofUrl ?? payment?.dpProofUrl ?? null,
    };
  });
  const totalCashOut = cashOutDetails.reduce((sum, row) => sum + row.total, 0);

  return {
    poId,
    totalCashIn,
    totalCashOut,
    netProfit: totalCashIn - totalCashOut,
    totalOrders: orders.length,
    totalSubsections,
    cashInDetails: Array.from(income.values()).sort(
      (a, b) =>
        a.itemName.localeCompare(b.itemName, "id") || a.unitPrice - b.unitPrice,
    ),
    cashOutDetails: cashOutDetails.sort((a, b) =>
      a.vendorName.localeCompare(b.vendorName, "id"),
    ),
    missingCosts: Array.from(missingCosts.values()).sort((a, b) =>
      a.productId.localeCompare(b.productId),
    ),
    outstandingPayments: {
      buyers: buyerPayments,
      vendors: vendorOrders
        .filter(({ paymentStatus }) => paymentStatus !== "PAID")
        .map(({ id, vendorName, paymentStatus }) => ({
          id,
          vendorName,
          paymentStatus,
        })),
      missingVendors: [...new Set(missingVendorPayments)].sort(),
    },
  };
}
