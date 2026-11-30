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

type ProductBody = {
  name?: unknown;
  price?: unknown;
  imageUrl?: unknown;
  designFileUrl?: unknown;
  designFileName?: unknown;
  designFileSize?: unknown;
  variants?: unknown;
};
function productData(body: ProductBody) {
  if (!validNonEmptyString(body.name) || !validPositiveInt(body.price))
    return null;
  if (body.variants !== undefined && !Array.isArray(body.variants)) return null;
  const variants = (body.variants ?? []) as unknown[];
  if (
    new Set(
      variants.map((variant) =>
        typeof variant === "object" && variant !== null
          ? String((variant as { typeName?: unknown }).typeName)
              .trim()
              .toLowerCase()
          : "",
      ),
    ).size !== variants.length ||
    !variants.every(
      (v): v is { typeName: string; options: string[] } =>
        typeof v === "object" &&
        v !== null &&
        validNonEmptyString((v as any).typeName) &&
        Array.isArray((v as any).options) &&
        (v as any).options.length > 0 &&
        (v as any).options.every(validNonEmptyString) &&
        new Set((v as any).options.map((x: string) => x.trim().toLowerCase()))
          .size === (v as any).options.length,
    )
  )
    return null;
  return {
    name: body.name.trim(),
    price: body.price,
    imageUrl: validNonEmptyString(body.imageUrl) ? body.imageUrl : null,
    designFileUrl: validNonEmptyString(body.designFileUrl)
      ? body.designFileUrl
      : null,
    designFileName: validNonEmptyString(body.designFileName)
      ? body.designFileName
      : null,
    designFileSize: validPositiveInt(body.designFileSize)
      ? body.designFileSize
      : null,
    variants: variants.map((v) => ({
      typeName: v.typeName.trim(),
      options: v.options.map((x) => x.trim()),
    })),
  };
}

export async function GET(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/products">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  return ok(
    (
      await prisma.product.findMany({
        where: { poId },
        include: { variants: true },
        orderBy: { createdAt: "asc" },
      })
    ).map(serializeProduct),
  );
}
export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/products">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const data = productData(await parseBody<ProductBody>(req));
  if (!data) return fail("Data barang atau varian tidak valid.");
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
  const product = await prisma.product.create({
    data: { poId, ...data, variants: { create: data.variants } },
    include: { variants: true },
  });
  return ok(serializeProduct(product), 201);
}
