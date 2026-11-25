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
    if (!Array.isArray(body.items)) return fail("Item paket tidak valid.");
    // Allow empty array - only validate non-empty items
    if (body.items.length > 0) {
      if (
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
    }
    items = body.items;
  }
  if (!Object.keys(data).length && items === undefined)
    return fail("Tidak ada data yang dapat diperbarui.");
  const pkg = await prisma.$transaction(async (tx) => {
    if (items !== undefined) {
      await tx.packageItem.deleteMany({ where: { packageId } });
      if (items.length > 0) {
        await tx.packageItem.createMany({
          data: items.map((i) => ({
            packageId,
            productId: i.productId,
            quantity: i.quantity,
          })),
        });
      }
    }
    const updated = await tx.package.findUnique({
      where: { id: packageId },
      include: {
        items: { include: { product: { include: { variants: true } } } },
      },
    });
    // Auto-delete empty package
    if (updated && updated.items.length === 0) {
      await tx.package.delete({ where: { id: packageId } });
      return { deleted: true, deletedId: packageId } as any;
    }
    return updated;
  });
  if (pkg && (pkg as any).deleted) {
    return ok({ deleted: true, deletedId: packageId });
  }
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
