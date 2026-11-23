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

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/packages/[packageId]">,
) {
  const { poId, packageId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const found = await prisma.package.findFirst({
    where: { id: packageId, poId },
  });
  if (!found) return fail("Paket tidak ditemukan.", 404, "NOT_FOUND");
  const body = await parseBody<any>(req);
  const data: any = {};
  if (body.name !== undefined) {
    if (!validNonEmptyString(body.name)) return fail("Nama paket tidak valid.");
    data.name = body.name.trim();
  }
  if (body.packagePrice !== undefined) {
    if (!validPositiveInt(body.packagePrice))
      return fail("Harga paket harus positif.");
    data.packagePrice = body.packagePrice;
  }
  if (body.imageUrl !== undefined) {
    if (body.imageUrl !== null && !validNonEmptyString(body.imageUrl))
      return fail("imageUrl tidak valid.");
    data.imageUrl = body.imageUrl?.trim() ?? null;
  }
  let items: any[] | undefined;
  if (body.items !== undefined) {
    if (
      !Array.isArray(body.items) ||
      !body.items.length ||
      !body.items.every(
        (i: any) =>
          validNonEmptyString(i?.productId) && validPositiveInt(i.quantity),
      ) ||
      new Set(body.items.map((i: any) => i.productId)).size !==
        body.items.length
    )
      return fail("Item paket tidak valid.");
    const products = await prisma.product.findMany({
      where: { poId, id: { in: body.items.map((i: any) => i.productId) } },
      select: { id: true },
    });
    if (products.length !== body.items.length)
      return fail("Semua barang paket harus berasal dari PO ini.");
    items = body.items;
  }
  if (!Object.keys(data).length && items === undefined)
    return fail("Tidak ada data yang dapat diperbarui.");
  const pkg = await prisma.$transaction(async (tx) => {
    if (items) await tx.packageItem.deleteMany({ where: { packageId } });
    return tx.package.update({
      where: { id: packageId },
      data: { ...data, ...(items ? { items: { create: items } } : {}) },
      include: {
        items: { include: { product: { include: { variants: true } } } },
      },
    });
  });
  return ok(serializePackage(pkg));
}
export async function DELETE(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/packages/[packageId]">,
) {
  const { poId, packageId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const result = await prisma.package.deleteMany({
    where: { id: packageId, poId },
  });
  if (!result.count) return fail("Paket tidak ditemukan.", 404, "NOT_FOUND");
  return ok({ deletedId: packageId });
}
