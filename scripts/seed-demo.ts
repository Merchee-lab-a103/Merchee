import type { Prisma } from "@prisma/client";
import { getBuyerCatalog, validateBuyerOrder } from "@/lib/buyer-orders";
import { demoAccounts, demoPoSlug, isDemoEnabled } from "@/lib/demo";
import { readObject, writeObject } from "@/lib/object-storage";
import { proofObjectKey } from "@/lib/payment-proof-reference";
import { prisma } from "@/lib/prisma";
import { jakartaDay } from "@/modules/vendor/model";

const organizationId = "merchee-demo-org";
const poId = "merchee-demo-po";
const proofKey = "00000000-0000-4000-8000-000000000002.png";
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
const fixtureStatuses = [
  "PAID",
  "PAID",
  "PAID",
  "PENDING_VERIFICATION",
  "PENDING_VERIFICATION",
  "UNPAID",
] as const;
const vendors = [
  {
    id: "demo-sinar-jaya",
    name: "Konveksi Sinar Jaya",
    category: "Vendor Merchee",
  },
  {
    id: "demo-lanyard-print",
    name: "Lanyard Print ID",
    category: "Percetakan",
  },
  { id: "demo-stickerin", name: "Stickerin", category: "Toko online" },
  { id: "demo-tumblr-co", name: "Tumblr.co", category: "Toko online" },
] as const;
const apparelSizes = { typeName: "Ukuran", options: ["S", "M", "L", "XL"] };
const products = [
  {
    id: "demo-kaos",
    name: "Kaos",
    price: 85_000,
    costPerPiece: 45_000,
    vendor: vendors[0],
    variants: [
      apparelSizes,
      { typeName: "Lengan", options: ["Pendek", "Panjang"] },
    ],
  },
  {
    id: "demo-crewneck",
    name: "Crewneck",
    price: 150_000,
    costPerPiece: 90_000,
    vendor: vendors[0],
    variants: [apparelSizes],
  },
  {
    id: "demo-tumbler",
    name: "Tumbler",
    price: 60_000,
    costPerPiece: 35_000,
    vendor: vendors[3],
    variants: [],
  },
  {
    id: "demo-lanyard",
    name: "Lanyard",
    price: 25_000,
    costPerPiece: 12_000,
    vendor: vendors[1],
    variants: [],
  },
  {
    id: "demo-sticker",
    name: "Sticker Set",
    price: 15_000,
    costPerPiece: 5_000,
    vendor: vendors[2],
    variants: [],
  },
];
const fields = [
  "Acara",
  "Desain",
  "Dokumentasi",
  "Kemitraan",
  "Kreatif",
  "Logistik",
  "Publikasi",
  "Teknis",
];

async function storeProof(orderId: string, png: Buffer<ArrayBuffer>) {
  const key = proofObjectKey(orderId, proofKey);
  // Reuse an upload left by a failed seed, including local storage's exclusive writes.
  const existing = await readObject(key).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    },
  );
  if (!existing) await writeObject(key, png, "image/png");
  else if (!png.equals(existing))
    throw new Error(`Demo proof conflict: ${key}`);
}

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
      const existing = await tx.preOrder.findUnique({
        where: { publicSlug: demoPoSlug },
      });
      if (existing) {
        if (
          existing.id !== poId ||
          existing.organizationId !== organizationId ||
          existing.picId !== demoAccounts.PIC.id
        )
          throw new Error("The demo PO slug is already in use.");
        return false;
      }

      const now = new Date();
      const orderCreatedAt = new Date(now.getTime() - 120_000);
      const proofUploadedAt = new Date(now.getTime() - 60_000);
      const daysFromNow = (days: number) =>
        new Date(now.getTime() + days * 86_400_000);
      await tx.user.createMany({
        data: [
          { ...demoAccounts.PIC, name: "PIC Demo", roles: ["PIC"] },
          { ...demoAccounts.BUYER, name: "Pembeli Demo", roles: ["BUYER"] },
        ],
      });
      await tx.organization.create({
        data: {
          id: organizationId,
          name: "COMPFEST · Demo",
          ownerId: demoAccounts.PIC.id,
        },
      });
      await tx.preOrder.create({
        data: {
          id: poId,
          organizationId,
          picId: demoAccounts.PIC.id,
          title: "Merch Staff COMPFEST 18",
          publicSlug: demoPoSlug,
          targetType: "STAFF",
          status: "OPEN",
          currentStep: 2,
          publishedAt: now,
          sizeChangeDeadline: daysFromNow(7),
          orderDeadline: daysFromNow(14),
          distributionDate: daysFromNow(21),
          distributionLocation: "Lokasi Pembagian Demo",
        },
      });
      await tx.vendor.createMany({ data: [...vendors] });
      for (const { vendor, variants, ...product } of products) {
        await tx.product.create({
          data: {
            ...product,
            poId,
            vendorId: vendor.id,
            vendorName: vendor.name,
            vendorSource: vendor.category,
            sampleStatus: "ACCEPTED",
            variants: { create: variants },
          },
        });
      }
      await tx.package.create({
        data: {
          poId,
          name: "Paket Staff",
          packagePrice: 110_000,
          items: {
            create: ["demo-kaos", "demo-lanyard", "demo-sticker"].map(
              (productId) => ({
                productId,
              }),
            ),
          },
        },
      });
      await tx.subsection.createMany({
        data: fields.map((name) => ({
          poId,
          name,
          hrName: `HR ${name} Demo`,
          hrWhatsapp: "0000000000",
        })),
      });
      const methods = await tx.paymentMethod.createManyAndReturn({
        data: [
          {
            poId,
            providerCode: "BCA",
            accountNumber: "0000000000",
            accountName: "SIMULASI DEMO",
          },
          {
            poId,
            providerCode: "GOPAY",
            accountNumber: "0000000000",
            accountName: "SIMULASI DEMO",
          },
        ],
      });

      const catalog = await getBuyerCatalog(demoPoSlug, tx);
      if (!catalog) throw new Error("Demo catalog was not created.");
      const [staffPackage] = catalog.packages;

      for (const [index, status] of fixtureStatuses.entries()) {
        const number = index + 1;
        const orderId = `demo-order-${number}`;
        const buyerId = `demo-sample-buyer-${number}`;
        const fullName = `Staf Demo ${number}`;
        const size = index % 2 === 0 ? "M" : "L";
        const addons =
          index === 0
            ? [
                {
                  productId: "demo-crewneck",
                  quantity: 1,
                  options: { Ukuran: size },
                },
              ]
            : index === 1
              ? [{ productId: "demo-tumbler", quantity: 1, options: {} }]
              : [];
        const order = validateBuyerOrder(catalog, {
          fullName,
          subsectionId: catalog.subsections[index].id,
          package: {
            id: staffPackage.id,
            options: Object.fromEntries(
              staffPackage.items.map(({ id, product }) => [
                id,
                product.id === "demo-kaos"
                  ? { Ukuran: size, Lengan: "Pendek" }
                  : {},
              ]),
            ),
          },
          items: addons,
        });
        if (order.error !== undefined) throw new Error(order.error);

        const { items, ...data } = order;
        const hasProof = status !== "UNPAID";
        if (hasProof) await storeProof(orderId, proofPng);
        await tx.user.create({
          data: {
            id: buyerId,
            name: fullName,
            email: `${buyerId}@merchee-demo.invalid`,
            roles: ["BUYER"],
          },
        });
        await tx.order.create({
          data: {
            ...data,
            id: orderId,
            poId,
            buyerId,
            status,
            createdAt: orderCreatedAt,
            paymentMethodId: hasProof
              ? methods.find(
                  ({ providerCode }) =>
                    providerCode === (index % 2 === 0 ? "BCA" : "GOPAY"),
                )?.id
              : undefined,
            proofImageUrl: hasProof ? proofKey : null,
            proofUploadedAt: hasProof ? proofUploadedAt : null,
            items: { create: items },
            statusHistory: {
              create: [
                {
                  status: "UNPAID",
                  createdAt: orderCreatedAt,
                },
                ...(hasProof
                  ? [
                      {
                        status: "PENDING_VERIFICATION" as const,
                        createdAt: proofUploadedAt,
                      },
                    ]
                  : []),
                ...(status === "PAID" ? [{ status, createdAt: now }] : []),
              ],
            },
          },
        });
      }
      return true;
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
