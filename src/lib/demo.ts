export const demoPoSlug = "merch-staff-compfest-18";

export const demoAccounts = {
  PIC: { id: "merchee-demo-pic", email: "pic@merchee-demo.invalid" },
  BUYER: { id: "merchee-demo-buyer", email: "pembeli@merchee-demo.invalid" },
  VENDOR: { id: "merchee-demo-vendor", email: "vendor@merchee-demo.invalid" },
} as const;

export function isDemoEnabled() {
  if (process.env.MERCHEE_DEMO_ENABLED !== "true") return false;
  try {
    return new URL(process.env.DATABASE_URL ?? "").pathname === "/merchee_demo";
  } catch {
    return false;
  }
}
