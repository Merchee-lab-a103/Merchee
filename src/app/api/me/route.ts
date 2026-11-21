import { ok } from "@/lib/api-stub";

export async function GET() {
  return ok({
    id: "usr_01",
    name: "Joachim Susatiyo",
    email: "joachim@example.com",
    image: null,
    roles: ["PIC", "BUYER"],
    organizations: [{ id: "org_01", name: "COMPFEST 18" }],
  });
}
