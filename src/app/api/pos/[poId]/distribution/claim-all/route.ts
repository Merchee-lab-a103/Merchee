import { fail } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { updateClaim } from "@/lib/distribution";
import { requireSameOrigin } from "@/lib/po-workflow";

/** PO umum: tandai semua pembeli yang siap diambil sudah mengambil pesanannya. */
export async function POST(
  req: Request,
  { params }: RouteContext<"/api/pos/[poId]/distribution/claim-all">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  // PO staff ditandai per bidang lewat HR.
  if (po.targetType !== "GENERAL")
    return fail("Tandai per bidang untuk PO staff.", 400, "STAFF_PO");
  return updateClaim({ poId }, null);
}
