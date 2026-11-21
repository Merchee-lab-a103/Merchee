import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function POST(req: NextRequest) {
  const body = await parseBody<{
    role: "PIC" | "BUYER" | "HR_BIDANG" | "VENDOR";
  }>(req);
  return ok({ addedRole: body.role ?? "BUYER", roles: ["PIC", "BUYER"] }, 201);
}
