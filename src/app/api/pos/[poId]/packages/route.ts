/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import {
  isDraft,
  poNotEditable,
  serializePackage,
  validNonEmptyString,
  validPositiveInt,
} from "@/lib/po-api";

async function packageData(poId: string, body: any) {
  if (
    !validNonEmptyString(body.name) ||
    !validPositiveInt(body.packagePrice) ||
    !Array.isArray(body.items) ||
    !body.items.length ||
    !body.items.every(
      (item: any) =>
        validNonEmptyString(item?.productId) && validPositiveInt(item.quantity),
    ) ||
    new Set(body.items.map((item: any) => item.productId)).size !==
      body.items.length
  )
    return null;
  const products = await prisma.product.findMany({
    where: { poId, id: { in: body.items.map((item: any) => item.productId) } },
    select: { id: true },
  });
  if (products.length !== body.items.length) return null;
  return {
    name: body.name.trim(),
    packagePrice: body.packagePrice,
    imageUrl: validNonEmptyString(body.imageUrl) ? body.imageUrl : null,
    items: body.items.map((item: any) => ({
      productId: item.productId,
      quantity: item.quantity,
    })),
  };
}
export async function GET(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/packages">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  return ok(
    (
      await prisma.package.findMany({
        where: { poId },
        include: {
          items: { include: { product: { include: { variants: true } } } },
        },
        orderBy: { createdAt: "asc" },
      })
    ).map(serializePackage),
  );
}
export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/packages">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const data = await packageData(poId, await parseBody(req));
  if (!data) return fail("Data paket atau item paket tidak valid.");
  const pkg = await prisma.package.create({
    data: {
      poId,
      name: data.name,
      packagePrice: data.packagePrice,
      imageUrl: data.imageUrl,
      items: { create: data.items },
    },
    include: {
      items: { include: { product: { include: { variants: true } } } },
    },
  });
  return ok(serializePackage(pkg), 201);
}
