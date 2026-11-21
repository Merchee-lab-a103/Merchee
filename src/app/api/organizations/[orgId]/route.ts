// file: src/app/api/organizations/[orgId]/route.ts
import { ok, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> },
) {
  const { orgId } = await params;
  const body = await parseBody<{ name?: string; description?: string }>(req);
  return ok({ id: orgId, ...body });
}
