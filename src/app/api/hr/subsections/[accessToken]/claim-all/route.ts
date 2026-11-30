import { requireSameOrigin } from "@/lib/po-workflow";
import { updateClaim } from "@/lib/distribution";

export async function POST(
  req: Request,
  { params }: RouteContext<"/api/hr/subsections/[accessToken]/claim-all">,
) {
  const { accessToken } = await params;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  return updateClaim({ token: accessToken }, null);
}
