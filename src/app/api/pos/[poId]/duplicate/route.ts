import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { fail, ok, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { isRecord } from "@/lib/buyer-variants";
import { lockPo } from "@/lib/po-lifecycle";
import { validNonEmptyString } from "@/lib/po-api";
import { requireSameOrigin } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/duplicate">,
) {
  const { poId } = await params;
  const { session, errorResponse } = await requirePoOwner(poId);
  if (!session) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  const body = await parseBody<unknown>(req);
  if (
    !isRecord(body) ||
    (body.targetType !== "STAFF" && body.targetType !== "GENERAL") ||
    !validNonEmptyString(body.title)
  )
    return fail("Judul PO dan untuk siapa PO ini wajib diisi.");
  const title = body.title.trim();
  const targetType = body.targetType;
  const orgId = validNonEmptyString(body.organizationId)
    ? body.organizationId
    : null;
  const orgName = validNonEmptyString(body.organizationName)
    ? body.organizationName.trim()
    : null;
  if (Boolean(orgId) === Boolean(orgName))
    return fail("Isi satu organisasi tujuan.");
  const picId = session.user.id;
  return prisma.$transaction(async (tx) => {
    if (!(await lockPo(tx, poId, true)))
      return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
    const source = await tx.preOrder.findUniqueOrThrow({
      where: { id: poId },
      include: {
        products: { include: { variants: true } },
        packages: { include: { items: true } },
        subsections: true,
        paymentMethods: true,
      },
    });
    const organization = orgId
      ? await tx.organization.findUnique({
          where: { id: orgId, ownerId: picId },
        })
      : await tx.organization.create({
          data: { ownerId: picId, name: orgName! },
        });
    if (!organization)
      return fail("Organisasi tidak ditemukan.", 404, "NOT_FOUND");
    const po = await tx.preOrder.create({
      data: {
        organizationId: organization.id,
        picId,
        title,
        publicSlug: `merch-${randomUUID()}`,
        targetType,
        // PO Umum tidak punya bidang, jadi bidang PO sumber tidak disalin.
        subsections: {
          create:
            targetType === "GENERAL"
              ? []
              : source.subsections.map(({ name, hrName, hrWhatsapp }) => ({
                  name,
                  hrName,
                  hrWhatsapp,
                })),
        },
        paymentMethods: {
          create: source.paymentMethods.map(
            ({ providerCode, accountName, accountNumber, qrUrl }) => ({
              providerCode,
              accountName,
              accountNumber,
              qrUrl,
            }),
          ),
        },
      },
    });
    const ids = new Map<string, string>();
    for (const product of source.products) {
      const {
        id,
        name,
        price,
        imageUrl,
        designFileUrl,
        designFileName,
        designFileSize,
        vendorId,
        vendorName,
        vendorSource,
        costPerPiece,
        sampleStatus,
      } = product;
      const newProduct = await tx.product.create({
        data: {
          poId: po.id,
          name,
          price,
          imageUrl,
          designFileUrl,
          designFileName,
          designFileSize,
          vendorId,
          vendorName,
          vendorSource,
          costPerPiece,
          sampleStatus,
          variants: {
            create: product.variants.map(({ typeName, options }) => ({
              typeName,
              options,
            })),
          },
        },
      });
      ids.set(id, newProduct.id);
    }
    for (const { name, packagePrice, imageUrl, items } of source.packages) {
      await tx.package.create({
        data: {
          poId: po.id,
          name,
          packagePrice,
          imageUrl,
          items: {
            create: items.flatMap(({ productId, quantity }) => {
              const mapped = ids.get(productId);
              return mapped ? [{ productId: mapped, quantity }] : [];
            }),
          },
        },
      });
    }
    return ok(
      {
        sourcePoId: poId,
        newPoId: po.id,
        status: po.status,
        currentStep: po.currentStep,
      },
      201,
    );
  });
}
