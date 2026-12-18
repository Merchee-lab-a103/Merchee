import type { Prisma } from "@prisma/client";
import { demoAccounts, isDemoEnabled } from "@/lib/demo";
import { prisma } from "@/lib/prisma";
import { jakartaDay } from "@/modules/vendor/model";
import { seedCompfest } from "./seed-compfest";

const organizationId = "merchee-demo-org";
// PNG fixture labeled “SIMULASI” for the private payment-proof store.
const proofPng = Buffer.from(
  `
iVBORw0KGgoAAAANSUhEUgAAAUAAAACgAgMAAAAAzV0PAAAADFBMVEXv9P8gNH2sttZpeaxNgRGNAAAA
CXBIWXMAAAsTAAALEwEAmpwYAAAC1UlEQVRoge3WTUgUYRzH8d/MYDI7DF7UPEQs6LqL5HbJXQ+DDApB
h2APrm2w6aPdPA0G4SX2UREUEYfQWGJI6RCil6AXhIJWPUmEHjSEFh091ElYlg5pL8Zu7NZChPt4Cv+f
0/MC35l54IEBCCGEEEIIIYQQQsiZJ28N+t6rFuS4mkJItgDFghIdbIkLHo3e09kc1yOQ4qr5KyhFUHEv
3jwoGPTxgML0GNRiUI0hDK9kCgb9gML0NPR0Iag7CAESEwyG88GXqHQKQV8ItYDwG/rywSdoLAZD/txT
hIM6ywVHUV0MVlfA54oHlRu54CR3ikFH52q3eBAvLIXp46ntYnBbTWGLiQe1uML0ITNSDPZ8Z9Bi4kE8
UJg+0mcVgko0yoDNUwRDCtOH77BCUOpfjAC1pwzymylHYqiWLagpxE4XrM0FZ7ijWEjLFnSONDAtHAwv
xBVL5zNw0LUYkxPHo8D0o8WYKnr1WqJWS5fOw3DQEnWVaPQTEKqJsppOwaDnB2+a9yCAADxHwMLCPNDk
OULTvGCQEELIWcV/D+dKNkpnJ3PMIZuQCs1MyWbp7ETkfgtySpP/nngqEDRt/nhlch9NGc1dfOt+5Zc9
8oRbP+HWuwhmgnJbG16XF8ya2WuTe9z/3L+9072xY726Lk05s1PO7DY+WIfLB4erB2UFb7Wb2Y+axBsq
DWMjWZepQ+84LiXRkDRkljV7h1bXlFQ5wf6smY1XSdyoOp/O2K0Z483tdS1ta5u2IZvPEr0jK+vlBc37
ZvZuPnhxPhdsHey7GjLsxoZ8sH9IJDjwrkriDecMZOzWjYft7NsFwzau2PlPlkZW1qSyggm2O9Cxtsf9
af+XjF23ayVYMrxp+z/bBnat3eWR1Y5EGT1ggQe9fHgfhiu7c17vBF/itjbm1ca8AQS9wWGZ8yWIME51
P/4Z1MR/rP8UKI48JeuEEEIIIYQQQggh/7mfyNzyXGQRge0AAAAASUVORK5CYII=
`,
  "base64",
);

async function seedVendorDemo(tx: Prisma.TransactionClient) {
  const account = demoAccounts.VENDOR;
  const user = await tx.user.upsert({
    where: { id: account.id },
    create: { ...account, name: "Vendor Demo", roles: ["VENDOR"] },
    update: {},
  });
  if (user.email !== account.email || !user.roles.includes("VENDOR"))
    throw new Error("The Vendor demo account ID is already in use.");

  const ownerId = user.id;
  await tx.portalVendorProfile.upsert({
    where: { userId: ownerId },
    update: {},
    create: {
      userId: ownerId,
      name: "Konveksi Sinar Jaya · Demo",
      city: "Bandung",
      whatsapp: "0000000000",
      provider: "BCA",
      accountNumber: "0000000000",
      accountName: "SIMULASI DEMO",
      capacity: 500,
      products: [
        { name: "Kaos", enabled: true, minimum: 48, price: 70_000, days: 14 },
        {
          name: "Crewneck",
          enabled: true,
          minimum: 24,
          price: 120_000,
          days: 14,
        },
      ],
    },
  });

  const designKey = "merchee-demo-portal-design";
  const dpProofKey = "merchee-demo-portal-dp";
  const finalProofKey = "merchee-demo-portal-final";
  await tx.portalVendorAsset.createMany({
    skipDuplicates: true,
    data: [
      { id: designKey, fileName: "desain-simulasi.png" },
      { id: dpProofKey, fileName: "bukti-dp-simulasi.png" },
      { id: finalProofKey, fileName: "bukti-pelunasan-simulasi.png" },
    ].map((asset) => ({ ...asset, mimeType: "image/png", bytes: proofPng })),
  });

  const now = new Date();
  const dueDate = jakartaDay(new Date(+now + 10 * 86_400_000));
  const startDate = jakartaDay(now);
  const items = [
    { name: "Kaos", variant: "M / Pendek", qty: 72, designKey },
    { name: "Kaos", variant: "L / Panjang", qty: 48, designKey },
  ];
  const order = {
    ownerId,
    requester: "Dina (PIC simulasi)",
    dueDate,
    startDate,
    items,
    dpAmount: 4_200_000,
    finalAmount: 4_200_000,
    dpProofKey,
    finalProofKey,
  };
  await tx.portalVendorOrder.createMany({
    skipDuplicates: true,
    data: [
      {
        ...order,
        id: "merchee-demo-portal-incoming",
        poRef: "simulasi-kaos-masuk",
        title: "Merch Panitia · Pesanan baru",
        // Pesanan masuk bersama bukti DP; vendor tinggal mengonfirmasi DP.
        state: "DP",
        history: [
          { action: "Pesanan masuk", at: now.toISOString() },
          { action: "Bukti DP dikirim", at: now.toISOString() },
        ],
      },
      {
        ...order,
        id: "merchee-demo-portal-shipped",
        poRef: "simulasi-kaos-dikirim",
        title: "Merch Panitia · Dikirim",
        state: "SHIPPED",
        shippedAt: now,
        shortages: [{ name: "Kaos", variant: "L / Panjang", qty: 1 }],
        history: [{ action: "Dikirim", at: now.toISOString() }],
      },
    ],
  });
  await tx.portalVendorQuote.createMany({
    skipDuplicates: true,
    data: [
      {
        id: "merchee-demo-portal-quote-shirts",
        ownerId,
        title: "Kaos Angkatan · Demo",
        dueDate,
        items,
      },
      {
        id: "merchee-demo-portal-quote-crewneck",
        ownerId,
        title: "Crewneck Panitia · Demo",
        dueDate,
        items: [{ name: "Crewneck", variant: "M", qty: 48, designKey }],
      },
    ],
  });
}

async function seedDemo() {
  if (!isDemoEnabled()) {
    throw new Error(
      "Set MERCHEE_DEMO_ENABLED=true and use the merchee_demo database.",
    );
  }

  return prisma.$transaction(
    async (tx) => {
      // Serialize seed runs without holding a lock on unrelated application rows.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(28110418)`;
      await seedVendorDemo(tx);
      for (const [account, name, role] of [
        [demoAccounts.PIC, "PIC Demo", "PIC"],
        [demoAccounts.BUYER, "Pembeli Demo", "BUYER"],
      ] as const) {
        const user = await tx.user.upsert({
          where: { id: account.id },
          create: { ...account, name, roles: [role] },
          update: {},
        });
        if (user.email !== account.email || !user.roles.includes(role))
          throw new Error(`The ${role} demo account ID is already in use.`);
      }
      const organization = await tx.organization.upsert({
        where: { id: organizationId },
        create: {
          id: organizationId,
          name: "COMPFEST · Demo",
          ownerId: demoAccounts.PIC.id,
        },
        update: {},
      });
      if (organization.ownerId !== demoAccounts.PIC.id)
        throw new Error("The demo organization ID is already in use.");

      return seedCompfest(tx, organizationId, demoAccounts.PIC.id);
    },
    { timeout: 120_000 },
  );
}

try {
  const created = await seedDemo();
  console.info(
    created
      ? "Demo fixtures created."
      : "Demo fixtures checked and missing fixtures seeded.",
  );
} finally {
  await prisma.$disconnect();
}
