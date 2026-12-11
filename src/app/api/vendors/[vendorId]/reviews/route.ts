import { fail, ok } from "@/lib/api-stub";
import { requirePic } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";

/** Daftar ulasan PIC untuk satu vendor portal (`vendorId` = user id vendor). */
export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/vendors/[vendorId]/reviews">,
) {
  const { errorResponse } = await requirePic();
  if (errorResponse) return errorResponse;
  const { vendorId } = await params;
  const profile = await prisma.portalVendorProfile.findUnique({
    where: { userId: vendorId },
    select: { name: true },
  });
  if (!profile) return fail("Vendor tidak ditemukan.", 404, "NOT_FOUND");
  const reviews = await prisma.vendorReview.findMany({
    where: { vendorOrder: { vendor: { userId: vendorId } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      stars: true,
      review: true,
      createdAt: true,
      vendorOrder: { select: { po: { select: { title: true } } } },
    },
  });
  return ok({
    name: profile.name,
    reviews: reviews.map(({ vendorOrder, ...review }) => ({
      ...review,
      poTitle: vendorOrder.po.title,
    })),
  });
}
