import { randomUUID } from "crypto";
import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { requirePic } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { validNonEmptyString } from "@/lib/po-api";

function slugFor(title: string) {
  const base =
    title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "po";
  return `merch-${base}-${randomUUID().slice(0, 8)}`;
}

export async function GET() {
  const { session, errorResponse } = await requirePic();
  if (errorResponse || !session) return errorResponse!;
  const pos = await prisma.preOrder.findMany({
    where: { picId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: {
      organization: true,
      _count: { select: { products: true, packages: true, orders: true } },
    },
  });
  return ok(
    pos.map((po) => ({
      id: po.id,
      organizationId: po.organizationId,
      organizationName: po.organization.name,
      title: po.title,
      targetType: po.targetType,
      status: po.status,
      currentStep: po.currentStep,
      orderDeadline: po.orderDeadline,
      publicSlug: po.publicSlug,
      stats: {
        totalOrders: po._count.orders,
        productCount: po._count.products,
        packageCount: po._count.packages,
      },
    })),
  );
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requirePic();
  if (errorResponse || !session) return errorResponse!;
  const body = await parseBody<{
    title?: unknown;
    targetType?: unknown;
    organizationId?: unknown;
    organizationName?: unknown;
  }>(req);
  if (!validNonEmptyString(body.title)) return fail("Judul PO wajib diisi.");
  const title = body.title.trim();
  if (body.targetType !== "STAFF" && body.targetType !== "GENERAL")
    return fail("Pilih untuk siapa PO ini.", 400, "INVALID_TARGET");
  // STAFF: dibagi per bidang lewat HR. GENERAL: tanpa bidang, pembeli ambil sendiri.
  const targetType = body.targetType;
  const hasId = validNonEmptyString(body.organizationId);
  const hasName = validNonEmptyString(body.organizationName);
  if (hasId === hasName)
    return fail("Pilih organisasi sendiri atau isi nama organisasi baru.");
  let organizationId: string;
  if (hasId) {
    const organization = await prisma.organization.findUnique({
      where: { id: body.organizationId as string },
    });
    if (!organization)
      return fail("Organisasi tidak ditemukan.", 404, "NOT_FOUND");
    if (organization.ownerId !== session.user.id)
      return fail(
        "Kamu tidak punya akses ke organisasi ini.",
        403,
        "FORBIDDEN",
      );
    organizationId = organization.id;
  } else {
    const po = await prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: {
          name: (body.organizationName as string).trim(),
          ownerId: session.user.id,
        },
      });
      return tx.preOrder.create({
        data: {
          organizationId: organization.id,
          picId: session.user.id,
          title,
          targetType,
          publicSlug: slugFor(title),
        },
        include: { organization: true },
      });
    });
    return ok(po, 201);
  }
  const po = await prisma.preOrder.create({
    data: {
      organizationId,
      picId: session.user.id,
      title,
      targetType,
      publicSlug: slugFor(title),
    },
    include: { organization: true },
  });
  return ok(po, 201);
}
