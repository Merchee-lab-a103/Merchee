import { requireAuth } from "@/lib/auth-session";
import { fail } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { downloadReport } from "@/lib/report-files";
import {
  missing,
  respondToOrder,
  respondToQuote,
  saveAvailability,
  saveProfile,
} from "@/modules/vendor/service";
import type { Item } from "@/modules/vendor/model";

type Context = RouteContext<"/api/vendor/[...path]">;

export async function GET(_request: Request, context: Context) {
  const { session, errorResponse } = await requireAuth();
  if (!session) return errorResponse!;
  const { path } = await context.params;
  if (path.length !== 3) return missing();
  const [resource, id, attachment] = path;
  const ownerId = session.user.id;
  if (
    !(await prisma.portalVendorProfile.findUnique({
      where: { userId: ownerId },
    }))
  )
    return missing();
  const order =
    resource === "pesanan"
      ? await prisma.portalVendorOrder.findFirst({ where: { id, ownerId } })
      : null;
  const quote =
    resource === "penawaran"
      ? await prisma.portalVendorQuote.findFirst({ where: { id, ownerId } })
      : null;
  if (!order && !quote) return missing();
  const items = (order?.items ?? quote?.items) as unknown as Item[];
  if (order && attachment === "rincian")
    return downloadReport(
      `Rincian ${order.title}`,
      [
        {
          name: "Rincian ukuran",
          headers: ["Barang", "Varian", "Jumlah"],
          kinds: ["text", "text", "number"],
          // Barang tanpa varian tampil "–", bukan "Tanpa varian".
          rows: items.map((item) => [
            item.name,
            item.variant === "Tanpa varian" ? null : item.variant,
            item.qty,
          ]),
        },
      ],
      "PDF",
    );
  const key =
    attachment === "dp"
      ? order?.dpProofKey
      : attachment === "pelunasan"
        ? order?.finalProofKey
        : /^desain-\d+$/.test(attachment)
          ? items[Number(attachment.slice(7))]?.designKey
          : undefined;
  if (!key) return missing();
  const asset = await prisma.portalVendorAsset.findUnique({
    where: { id: key },
  });
  if (!asset) return missing();
  return new Response(Uint8Array.from(asset.bytes), {
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Disposition": `attachment; filename="${asset.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request, context: Context) {
  const { session, errorResponse } = await requireAuth();
  if (!session) return errorResponse!;
  const origin = request.headers.get("origin");
  if (
    origin &&
    origin !== new URL(process.env.BETTER_AUTH_URL || request.url).origin
  ) {
    return fail("Permintaan tidak diizinkan.", 403, "FORBIDDEN");
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return fail("Data tidak valid.");
  const { path } = await context.params;
  const [resource, id] = path;
  if (resource === "profil" && path.length === 1)
    return saveProfile(session.user, body);
  const ownerId = session.user.id;
  if (
    !(await prisma.portalVendorProfile.findUnique({
      where: { userId: ownerId },
    }))
  )
    return missing();
  if (resource === "ketersediaan" && path.length === 1)
    return saveAvailability(ownerId, body);
  if (resource === "pesanan" && path.length === 2)
    return respondToOrder(ownerId, id, body);
  if (resource === "penawaran" && path.length === 2)
    return respondToQuote(ownerId, id, body);
  return missing();
}
