import { randomBytes, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { downloadReport } from "@/lib/report-files";
import { jakartaDay } from "@/modules/vendor/model";
import { invitationHash } from "@/modules/vendor/service";

const [ownerId, email] = process.argv.slice(2);
if (
  !ownerId ||
  !email?.includes("@") ||
  process.env.NODE_ENV === "production" ||
  process.env.MERCHEE_VENDOR_FIXTURES !== "true" ||
  !["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(process.env.DATABASE_URL ?? "").hostname,
  )
) {
  throw new Error(
    "Use a local test database and pass the signed-in test user's ID and email.",
  );
}

const token = randomBytes(32).toString("hex");
const startDate = jakartaDay();
const dueDate = jakartaDay(new Date(Date.now() + 10 * 86400_000));
const designKey = randomUUID();
const dpProofKey = randomUUID();
const finalProofKey = randomUUID();
const items = [
  { name: "Kaos panitia", variant: "M / Lengan pendek", qty: 24, designKey },
  { name: "Kaos panitia", variant: "L / Lengan panjang", qty: 12, designKey },
];
const title = "Merch Panitia · Simulasi";

try {
  const assets = await Promise.all(
    [
      {
        id: designKey,
        fileName: "desain-simulasi.pdf",
        title: "Desain simulasi kaos",
      },
      {
        id: dpProofKey,
        fileName: "bukti-dp-simulasi.pdf",
        title: "Bukti DP simulasi",
      },
      {
        id: finalProofKey,
        fileName: "bukti-pelunasan-simulasi.pdf",
        title: "Bukti pelunasan simulasi",
      },
    ].map(async (asset) => {
      const pdf = await downloadReport(
        asset.title,
        [
          {
            name: "Contoh",
            headers: ["Catatan"],
            rows: [["Data sintetis untuk pengujian Vendor"]],
          },
        ],
        "PDF",
      );
      return {
        id: asset.id,
        fileName: asset.fileName,
        mimeType: "application/pdf",
        bytes: new Uint8Array(await pdf.arrayBuffer()),
      };
    }),
  );
  const order = {
    poRef: `simulation-${randomUUID()}`,
    title,
    requester: "Dina (PIC simulasi)",
    dueDate,
    startDate,
    items,
    dpAmount: 720_000,
    finalAmount: 720_000,
    dpProofKey,
    finalProofKey,
    // Pesanan masuk bersama bukti DP; vendor tinggal mengonfirmasi DP.
    state: "DP",
    shortages: [
      { name: "Kaos panitia", variant: "L / Lengan panjang", qty: 1 },
    ],
  };
  await prisma.$transaction(async (tx) => {
    await tx.portalVendorAsset.createMany({ data: assets });
    const invited = await tx.portalVendorOrder.create({ data: order });
    await tx.portalVendorInvitation.create({
      data: {
        tokenHash: invitationHash(token),
        email: email.toLowerCase(),
        orderId: invited.id,
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      },
    });
    await tx.portalVendorOrder.create({
      data: {
        ...order,
        ownerId,
        title: "Pesanan aktif · Simulasi",
        state: "MATERIALS",
        shortages: [],
        finalProofKey: null,
        history: [
          { action: "DP dikonfirmasi", at: new Date().toISOString() },
          { action: "Bahan", at: new Date().toISOString() },
        ],
      },
    });
    await tx.portalVendorQuote.create({
      data: { ownerId, title: "Permintaan kaos · Simulasi", dueDate, items },
    });
  });
  console.log(
    new URL(
      `/vendor/undangan/${token}`,
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    ).href,
  );
} finally {
  await prisma.$disconnect();
}
