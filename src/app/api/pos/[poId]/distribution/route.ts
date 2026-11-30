import { requirePoOwner } from "@/lib/auth-session";
import { readPicDistribution } from "@/lib/distribution";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/pos/[poId]/distribution">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  return readPicDistribution(poId);
}
