import type { Prisma } from "@prisma/client";

import {
  type BuyerEmailContent,
  type EmailLine,
  renderBuyerEmail,
} from "@/lib/buyer-email-html";
import { shortDateTime } from "@/lib/format";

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
  fullName: true,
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
      targetType: true,
      orderDeadline: true,
      distributionDate: true,
      distributionLocation: true,
      organization: { select: { name: true } },
      pic: { select: { name: true } },
    },
  },
  items: {
    select: {
      id: true,
      quantity: true,
      unitPriceSnapshot: true,
      selectedOptions: true,
      product: {
        select: {
          name: true,
          variants: { select: { typeName: true }, orderBy: { id: "asc" } },
        },
      },
      package: { select: { id: true, name: true, packagePrice: true } },
    },
    orderBy: { id: "asc" },
  },
} satisfies Prisma.OrderSelect;

type Details = Prisma.OrderGetPayload<{ select: typeof notificationDetails }>;
type Kind = "REMINDER" | "APPROVED" | "REJECTED" | "PICKUP";
/** `html` kosong untuk email lama yang sudah antre sebelum ada versi HTML. */
export type BuyerMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

/** Pilihan varian sesuai urutan jenis varian barang, mis. ["L", "lengan pendek"]. */
function optionValues(
  options: Prisma.JsonValue,
  variants: { typeName: string }[],
) {
  if (!options || typeof options !== "object" || Array.isArray(options))
    return [];
  return variants.flatMap(({ typeName }) => {
    const value = (options as Record<string, unknown>)[typeName];
    return typeof value === "string" ? [value] : [];
  });
}

/** Ringkasan seperti "Pesanan kamu" di halaman status: paket dulu, lalu beli satuan. */
function orderLines(order: Details): EmailLine[] {
  const packages = new Map<string, EmailLine>();
  const standalone: EmailLine[] = [];
  for (const line of order.items) {
    const name =
      line.product.name + (line.quantity > 1 ? ` × ${line.quantity}` : "");
    const options = optionValues(line.selectedOptions, line.product.variants);
    if (line.package) {
      const group = packages.get(line.package.id) ?? {
        name: line.package.name,
        amount: line.package.packagePrice,
        items: [],
      };
      group.items.push([name, ...options].join(" · "));
      packages.set(line.package.id, group);
    } else {
      standalone.push({
        name,
        amount: line.quantity * line.unitPriceSnapshot,
        items: options.length ? [options.join(" · ")] : [],
      });
    }
  }
  const [only] = packages.values();
  if (packages.size === 1 && only)
    only.amount =
      order.totalAmount -
      standalone.reduce((sum, line) => sum + (line.amount ?? 0), 0);
  return [...packages.values(), ...standalone];
}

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
  const buyer = order.fullName.trim().split(/\s+/)[0] || "Halo";
  const panitia = order.po.pic.name.trim();
  const from = `Dikirim ${panitia ? `${panitia}, ` : ""}Panitia ${order.po.organization.name}.`;
  const deadline = order.po.orderDeadline
    ? shortDateTime(order.po.orderDeadline.toISOString())
    : null;
  let content: Omit<BuyerEmailContent, "summary" | "logoUrl" | "preheader">;
  switch (kind) {
    case "REMINDER": {
      const deadlineText = order.po.orderDeadline
        ? localDateTime.format(order.po.orderDeadline) + " WIB"
        : "Belum ditentukan";
      occurrence = ":" + reminderDay(now);
      subject = "Pesanan merch kamu belum dibayar";
      text = `Total: Rp${order.totalAmount.toLocaleString("id-ID")}\nBatas bayar: ${deadlineText}\nBayar: ${payment}`;
      content = {
        title: `${buyer}, pesananmu belum dibayar`,
        line: order.po.orderDeadline
          ? `${order.po.title} ditutup ${shortDateTime(order.po.orderDeadline.toISOString())}.`
          : `Pesananmu di ${order.po.title} menunggu pembayaran.`,
        button: { label: "Bayar & upload bukti →", url: payment.href },
        footer: `${from} Sudah bayar? Abaikan email ini.`,
      };
      break;
    }
    case "APPROVED":
      occurrence = ":" + (order.proofUploadedAt?.toISOString() ?? "legacy");
      subject = "Pembayaran kamu diterima";
      text = `Bukti pembayaran kamu telah diterima.\nLihat pesanan: ${tracking}`;
      content = {
        title: `${buyer}, pembayaranmu diterima`,
        line: `Panitia sudah mengecek bukti bayarmu untuk ${order.po.title}.`,
        button: { label: "Lihat pesanan →", url: tracking.href },
        footer: `${from} Kami kabari lagi saat merch siap diambil.`,
      };
      break;
    case "REJECTED":
      occurrence = ":" + (order.proofUploadedAt?.toISOString() ?? "legacy");
      subject = "Bukti pembayaran kamu ditolak";
      text = `Alasan: ${order.rejectionReason}\nUnggah ulang bukti: ${payment}`;
      content = {
        title: `${buyer}, bukti bayarmu ditolak`,
        line: deadline
          ? `Unggah ulang bukti sebelum ${deadline} supaya pesananmu tetap diproses.`
          : "Unggah ulang bukti supaya pesananmu tetap diproses.",
        box: {
          tone: "danger",
          label: "Alasan dari panitia",
          text: order.rejectionReason?.trim() || "Tidak ada alasan tertulis.",
        },
        button: { label: "Unggah ulang bukti →", url: payment.href },
        footer: `${from} Ada pertanyaan? Balas lewat panitia.`,
      };
      break;
    case "PICKUP": {
      const hr =
        order.subsection?.poId === order.poId
          ? order.subsection?.hrName.trim()
          : "";
      const date = order.po.distributionDate
        ? localDate.format(order.po.distributionDate)
        : "Belum ditentukan";
      const location =
        order.po.distributionLocation?.trim() || "Belum ditentukan";
      // PO umum tidak punya bidang: pembeli ambil sendiri, tanpa HR.
      const viaHr = order.po.targetType === "STAFF";
      subject = "Merch kamu siap diambil";
      text = `${viaHr ? `HR: ${hr || "Belum ditentukan"}\n` : ""}Tanggal: ${date}\nLokasi: ${location}\nLihat pesanan: ${tracking}`;
      content = {
        title: `${buyer}, merchmu siap diambil`,
        line: viaHr
          ? `Ambil pesanan ${order.po.title} lewat HR bidangmu.`
          : `Ambil pesanan ${order.po.title} di lokasi pembagian.`,
        box: {
          tone: "info",
          rows: [
            ...(viaHr
              ? [["HR", hr || "Belum ditentukan"] as [string, string]]
              : []),
            ["Tanggal", date],
            ["Lokasi", location],
          ],
        },
        button: { label: "Lihat pesanan →", url: tracking.href },
        footer: `${from} Tunjukkan halaman pesanan saat mengambil.`,
      };
      break;
    }
  }
  const payload: BuyerMessage = {
    to: order.buyer.email,
    subject,
    text: `PO ${order.po.title}\n\n${text}`,
    html: renderBuyerEmail({
      ...content,
      preheader: content.line,
      summary: { lines: orderLines(order), total: order.totalAmount },
      logoUrl: new URL("/logo-png.png", base).href,
    }),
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
