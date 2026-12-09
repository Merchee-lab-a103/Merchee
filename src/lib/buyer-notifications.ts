import type { Prisma } from "@prisma/client";

export const mailEnabled = () => process.env.MERCHEE_MAILPIT_ENABLED === "true";

const localDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jakarta",
  dateStyle: "short",
});
const localDate = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  dateStyle: "long",
});
const localDateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  dateStyle: "long",
  timeStyle: "short",
});
export const reminderDay = (now = new Date()) => localDay.format(now);

export const notificationDetails = {
  id: true,
  totalAmount: true,
  rejectionReason: true,
  proofUploadedAt: true,
  buyer: { select: { email: true } },
  subsection: { select: { hrName: true, poId: true } },
  poId: true,
  po: {
    select: {
      publicSlug: true,
      title: true,
      orderDeadline: true,
      distributionDate: true,
      distributionLocation: true,
    },
  },
} satisfies Prisma.OrderSelect;

type Details = Prisma.OrderGetPayload<{ select: typeof notificationDetails }>;
type Kind = "REMINDER" | "APPROVED" | "REJECTED" | "PICKUP";
export type BuyerMessage = { to: string; subject: string; text: string };

export function buyerEmail(order: Details, kind: Kind, now = new Date()) {
  const base = new URL(
    process.env.NEXT_PUBLIC_APP_URL ||
      process.env.BETTER_AUTH_URL ||
      "http://localhost:3000",
  );
  const path = `/po/${encodeURIComponent(order.po.publicSlug)}`;
  const payment = new URL(path + "/bayar", base);
  const tracking = new URL(path + "/pesanan", base);
  let subject: string;
  let text: string;
  let occurrence = "";
  switch (kind) {
    case "REMINDER": {
      const deadline = order.po.orderDeadline
        ? localDateTime.format(order.po.orderDeadline) + " WIB"
        : "Belum ditentukan";
      occurrence = ":" + reminderDay(now);
      subject = "Pengingat pembayaran";
      text = `Total: Rp${order.totalAmount.toLocaleString("id-ID")}\nBatas bayar: ${deadline}\nBayar: ${payment}`;
      break;
    }
    case "APPROVED":
      occurrence = ":" + (order.proofUploadedAt?.toISOString() ?? "legacy");
      subject = "Pembayaran diterima";
      text = `Bukti pembayaran kamu telah diterima.\nLihat pesanan: ${tracking}`;
      break;
    case "REJECTED":
      occurrence = ":" + (order.proofUploadedAt?.toISOString() ?? "legacy");
      subject = "Bukti pembayaran ditolak";
      text = `Alasan: ${order.rejectionReason}\nUnggah ulang bukti: ${payment}`;
      break;
    case "PICKUP": {
      const hr =
        order.subsection?.poId === order.poId
          ? order.subsection?.hrName.trim()
          : "";
      const date = order.po.distributionDate
        ? localDate.format(order.po.distributionDate)
        : "Belum ditentukan";
      subject = "Siap diambil";
      text = `HR: ${hr || "Belum ditentukan"}\nTanggal: ${date}\nLokasi: ${order.po.distributionLocation?.trim() || "Belum ditentukan"}\nLihat pesanan: ${tracking}`;
      break;
    }
  }
  const payload: BuyerMessage = {
    to: order.buyer.email,
    subject,
    text: `PO ${order.po.title}\n\n${text}`,
  };
  return {
    key: `${kind}:${order.id}${occurrence}`,
    orderId: order.id,
    kind,
    payload,
  };
}

export async function queueBuyerStatus(
  tx: Prisma.TransactionClient,
  orderIds: string[],
  kinds: Exclude<Kind, "REMINDER">[],
) {
  if (!mailEnabled() || !orderIds.length) return;
  const orders = await tx.order.findMany({
    where: { id: { in: orderIds } },
    select: notificationDetails,
  });
  if (orders.length)
    await tx.buyerEmail.createMany({
      data: orders.flatMap((order) =>
        kinds.map((kind) => buyerEmail(order, kind)),
      ),
      skipDuplicates: true,
    });
}
