import { fail, ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { optionsOf } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";

type Item = {
  id: string;
  name: string;
  quantity: number;
  options: string[];
  amount?: number;
};

/** Satu pesanan untuk halaman hasil scan QR pembagian (hi-fi 35e). */
export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/pos/[poId]/orders/[orderId]">,
) {
  const { poId, orderId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const order = await prisma.order.findFirst({
    where: { id: orderId, poId },
    select: {
      id: true,
      fullName: true,
      status: true,
      claimedAt: true,
      totalAmount: true,
      items: {
        select: {
          id: true,
          quantity: true,
          unitPriceSnapshot: true,
          selectedOptions: true,
          product: {
            select: {
              name: true,
              variants: { select: { typeName: true }, orderBy: { id: "asc" } },
            },
          },
          package: { select: { id: true, name: true, packagePrice: true } },
        },
        orderBy: { id: "asc" },
      },
      statusHistory: {
        where: { status: "PAID" },
        select: { createdAt: true },
        orderBy: { createdAt: "asc" },
        take: 1,
      },
    },
  });
  if (!order) return fail("Pesanan tidak ditemukan.", 404, "NOT_FOUND");

  // Dikelompokkan seperti "Pesanan kamu" di halaman status pembeli.
  const packages = new Map<
    string,
    { id: string; name: string; amount: number; items: Item[] }
  >();
  const standalone: Item[] = [];
  for (const line of order.items) {
    const chosen = optionsOf(line.selectedOptions);
    const item = {
      id: line.id,
      name: line.product.name,
      quantity: line.quantity,
      options: line.product.variants.flatMap(({ typeName }) =>
        chosen[typeName] ? [chosen[typeName]] : [],
      ),
    };
    if (line.package) {
      const group = packages.get(line.package.id) ?? {
        id: line.package.id,
        name: line.package.name,
        amount: line.package.packagePrice,
        items: [],
      };
      group.items.push(item);
      packages.set(line.package.id, group);
    } else {
      standalone.push({
        ...item,
        amount: line.quantity * line.unitPriceSnapshot,
      });
    }
  }
  const [only] = packages.values();
  if (packages.size === 1 && only)
    only.amount =
      order.totalAmount -
      standalone.reduce((sum, line) => sum + (line.amount ?? 0), 0);

  return ok({
    id: order.id,
    buyerName: order.fullName,
    status: order.status,
    claimedAt: order.claimedAt,
    paidAt: order.statusHistory[0]?.createdAt ?? null,
    totalAmount: order.totalAmount,
    packages: [...packages.values()],
    standalone,
  });
}
