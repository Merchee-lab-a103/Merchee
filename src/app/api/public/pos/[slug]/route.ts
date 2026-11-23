import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { serializePackage, serializeProduct } from "@/lib/po-api";

export async function GET(
  _req: NextRequest,
  { params }: RouteContext<"/api/public/pos/[slug]">,
) {
  const { slug } = await params;
  const po = await prisma.preOrder.findFirst({
    where: {
      publicSlug: slug,
      status: { in: ["OPEN", "CLOSED", "COMPLETED"] },
    },
    include: {
      organization: { select: { id: true, name: true } },
      paymentMethods: true,
      products: { include: { variants: true }, orderBy: { createdAt: "asc" } },
      packages: {
        include: {
          items: { include: { product: { include: { variants: true } } } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!po) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
  return ok({
    id: po.id,
    slug: po.publicSlug,
    title: po.title,
    targetType: po.targetType,
    status: po.status,
    organization: po.organization,
    schedule: {
      orderDeadline: po.orderDeadline,
      sizeChangeDeadline: po.sizeChangeDeadline,
      distributionDate: po.distributionDate,
      distributionLocation: po.distributionLocation,
    },
    paymentMethods: po.paymentMethods.map(
      ({ id, providerCode, accountNumber, accountName, qrUrl }) => ({
        id,
        providerCode,
        accountNumber,
        accountName,
        qrUrl,
      }),
    ),
    products: po.products.map(serializeProduct),
    packages: po.packages.map(serializePackage),
  });
}
