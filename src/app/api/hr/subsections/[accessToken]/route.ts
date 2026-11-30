import { readHr } from "@/lib/distribution";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/hr/subsections/[accessToken]">,
) {
  const { accessToken } = await params;
  return readHr(accessToken);
}
