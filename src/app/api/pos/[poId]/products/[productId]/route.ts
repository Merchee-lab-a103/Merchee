/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { verifyAsset } from "@/lib/uploaded-assets";
import {
  isDraft,
  poNotEditable,
  serializeProduct,
  validNonEmptyString,
  validPositiveInt,
} from "@/lib/po-api";

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/products/[productId]">,
) {
  const { poId, productId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const existing = await prisma.product.findFirst({
    where: { id: productId, poId },
  });
  if (!existing) return fail("Barang tidak ditemukan.", 404, "NOT_FOUND");
  const body = await parseBody<any>(req);
  const data: any = {};
  if (body.name !== undefined) {
    if (!validNonEmptyString(body.name))
      return fail("Nama barang tidak valid.");
    data.name = body.name.trim();
  }
  if (body.price !== undefined) {
    if (!validPositiveInt(body.price))
      return fail("Harga harus bilangan bulat positif.");
    data.price = body.price;
  }
  for (const field of ["imageUrl", "designFileUrl", "designFileName"] as const)
    if (body[field] !== undefined) {
      if (body[field] !== null && !validNonEmptyString(body[field]))
        return fail(`${field} tidak valid.`);
      data[field] = body[field]?.trim() ?? null;
    }
  if (body.designFileSize !== undefined) {
    if (body.designFileSize !== null && !validPositiveInt(body.designFileSize))
      return fail("Ukuran berkas tidak valid.");
    data.designFileSize = body.designFileSize;
  }
  if (
    (data.imageUrl?.startsWith("/api/uploads/") &&
      !(await verifyAsset(
        prisma,
        data.imageUrl,
        po.picId,
        poId,
        "PRODUCT_IMAGE",
      ))) ||
    (data.designFileUrl?.startsWith("/api/uploads/") &&
      !(await verifyAsset(
        prisma,
        data.designFileUrl,
        po.picId,
        poId,
        "DESIGN",
      )))
  )
    return fail("Unggahan barang tidak valid.");
  let variants: { typeName: string; options: string[] }[] | undefined;
  if (body.variants !== undefined) {
    if (
      !Array.isArray(body.variants) ||
      new Set(
        body.variants.map((v: any) => String(v?.typeName).trim().toLowerCase()),
      ).size !== body.variants.length ||
      !body.variants.every(
        (v: any) =>
          validNonEmptyString(v?.typeName) &&
          Array.isArray(v.options) &&
          v.options.length &&
          v.options.every(validNonEmptyString) &&
          new Set(v.options.map((x: string) => x.trim().toLowerCase())).size ===
            v.options.length,
      )
    )
      return fail("Varian tidak valid.");
    variants = body.variants.map((v: any) => ({
      typeName: v.typeName.trim(),
      options: v.options.map((x: string) => x.trim()),
    }));
  }
  if (!Object.keys(data).length && variants === undefined)
    return fail("Tidak ada data yang dapat diperbarui.");
  const product = await prisma.$transaction(async (tx) => {
    if (variants) await tx.productVariant.deleteMany({ where: { productId } });
    return tx.product.update({
      where: { id: productId },
      data: {
        ...data,
        ...(variants ? { variants: { create: variants } } : {}),
      },
      include: { variants: true },
    });
  });
  return ok(serializeProduct(product));
}
export async function DELETE(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/products/[productId]">,
) {
  const { poId, productId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const product = await prisma.product.findFirst({
    where: { id: productId, poId },
    include: { packageItems: true },
  });
  if (!product) return fail("Barang tidak ditemukan.", 404, "NOT_FOUND");
  const force = req.nextUrl.searchParams.get("force") === "true";
  if (product.packageItems.length && !force)
    return fail(
      "Barang masih digunakan dalam paket.",
      409,
      "PRODUCT_IN_PACKAGE",
    );
  await prisma.$transaction(async (tx) => {
    if (force) await tx.packageItem.deleteMany({ where: { productId } });
    await tx.product.delete({ where: { id: productId } });

    // NEW: Find and delete empty packages in this PO
    const packagesWithItems = await tx.package.findMany({
      where: { poId },
      include: { items: true },
    });
    const emptyPackageIds = packagesWithItems
      .filter((p) => p.items.length === 0)
      .map((p) => p.id);
    if (emptyPackageIds.length > 0) {
      await tx.package.deleteMany({ where: { id: { in: emptyPackageIds } } });
    }
  });
  return ok({ deletedId: productId, forced: force });
}
