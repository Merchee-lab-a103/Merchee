import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-stub";
import { lockPo } from "@/lib/po-lifecycle";
import { beginProduction } from "@/lib/production";
import {
  providers,
  stages,
  stageStates,
  tierTotal,
  validDate,
  type History,
  type Item,
  type Offer,
  type ProductRule,
  type Tier,
} from "./model";

export const invitationHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const missing = () =>
  fail("Data vendor tidak ditemukan.", 404, "NOT_FOUND");
const conflict = () =>
  fail("Status sudah berubah. Muat ulang halaman.", 409, "INVALID_STATUS");
const bad = () => fail("Periksa kembali data yang diisi.");
type Account = { id: string; email: string };
type Body = Record<string, unknown>;
const integer = (
  value: unknown,
  min: number,
  max = 2147483647,
): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max;
const record = (value: unknown): value is Body =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));
// Alasan wajib saat vendor menolak / bilang pembayaran belum masuk.
const reasonOf = (value: unknown) =>
  typeof value === "string" && value.trim() && value.trim().length <= 300
    ? value.trim()
    : null;

export async function readInvitation(user: Account, token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const invite = await prisma.portalVendorInvitation.findFirst({
    where: {
      tokenHash: invitationHash(token),
      expiresAt: { gt: new Date() },
      redeemedBy: null,
      email: user.email.toLowerCase(),
    },
  });
  if (!invite) return null;
  return prisma.portalVendorOrder.findFirst({
    where: { id: invite.orderId, ownerId: null },
  });
}

export async function saveProfile(user: Account, body: Body) {
  const fields = [
    "name",
    "city",
    "whatsapp",
    "provider",
    "accountNumber",
    "accountName",
  ] as const;
  const data = Object.fromEntries(
    fields.map((field) => [
      field,
      typeof body[field] === "string" ? body[field].trim() : "",
    ]),
  ) as Record<(typeof fields)[number], string>;
  if (
    Object.values(data).some((value) => !value || value.length > 120) ||
    !providers.includes(data.provider) ||
    !/^\+?[\d ()-]{8,24}$/.test(data.whatsapp) ||
    data.whatsapp.replace(/\D/g, "").length < 8 ||
    !/^\d[\d -]*$/.test(data.accountNumber)
  )
    return bad();
  if (
    body.token !== undefined &&
    (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token))
  )
    return missing();
  const token = typeof body.token === "string" ? body.token : null;
  const unavailable = new Error("Invitation unavailable");
  try {
    const destination = await prisma.$transaction(async (tx) => {
      if (token) {
        const where = {
          tokenHash: invitationHash(token),
          email: user.email.toLowerCase(),
          expiresAt: { gt: new Date() },
          redeemedBy: null,
        };
        const invite = await tx.portalVendorInvitation.updateManyAndReturn({
          where,
          data: { redeemedBy: user.id },
        });
        if (invite.length !== 1) throw unavailable;
        const order = await tx.portalVendorOrder.updateMany({
          where: { id: invite[0].orderId, ownerId: null },
          data: {
            ownerId: user.id,
            history: [
              { action: "Pesanan masuk", at: new Date().toISOString() },
            ],
          },
        });
        if (order.count !== 1) throw unavailable;
      }
      await tx.portalVendorProfile.upsert({
        where: { userId: user.id },
        update: data,
        create: { ...data, userId: user.id },
      });
      return token ? "/vendor/pesanan" : "/vendor/ketersediaan";
    });
    return ok({ destination });
  } catch (error) {
    if (error === unavailable) return missing();
    throw error;
  }
}

export async function saveAvailability(ownerId: string, body: Body) {
  const { capacity, closedDates, products } = body;
  if (
    !integer(capacity, 1) ||
    !Array.isArray(closedDates) ||
    closedDates.length > 366 ||
    !closedDates.every(validDate) ||
    !Array.isArray(products) ||
    products.length > 100
  )
    return bad();
  const rules: ProductRule[] = [];
  for (const row of products) {
    if (
      !record(row) ||
      typeof row.name !== "string" ||
      !row.name.trim() ||
      row.name.length > 120 ||
      typeof row.enabled !== "boolean" ||
      !integer(row.minimum, 1) ||
      !integer(row.price, 1) ||
      !integer(row.days, 1, 365) ||
      rules.some(
        ({ name }) =>
          name.toLowerCase() === (row.name as string).trim().toLowerCase(),
      )
    )
      return bad();
    rules.push({
      name: row.name.trim(),
      enabled: row.enabled,
      minimum: row.minimum,
      price: row.price,
      days: row.days,
    });
  }
  await prisma.portalVendorProfile.update({
    where: { userId: ownerId },
    data: {
      capacity,
      closedDates: [...new Set(closedDates)].sort(),
      products: rules,
    },
  });
  return ok({ saved: true });
}

export async function respondToQuote(ownerId: string, id: string, body: Body) {
  const quote = await prisma.portalVendorQuote.findFirst({
    where: { id, ownerId },
  });
  if (!quote) return missing();
  if (quote.state !== "OPEN") return conflict();
  let offer: Offer | undefined;
  if (body.action === "send") {
    const { tiers, delivery, dp = 0 } = body;
    if (
      !Array.isArray(tiers) ||
      !tiers.length ||
      tiers.length > 30 ||
      !validDate(delivery) ||
      !integer(dp, 0, 100)
    )
      return bad();
    const prices: Tier[] = [];
    for (const row of tiers) {
      if (
        !record(row) ||
        !integer(row.minimum, 1) ||
        !integer(row.price, 1) ||
        prices.some(({ minimum }) => minimum === row.minimum)
      )
        return bad();
      prices.push({ minimum: row.minimum, price: row.price });
    }
    const total = tierTotal(
      prices,
      (quote.items as unknown as Item[]).reduce(
        (sum, item) => sum + item.qty,
        0,
      ),
    );
    if (!integer(total, 1)) return bad();
    offer = {
      tiers: prices.sort((a, b) => a.minimum - b.minimum),
      delivery,
      dp,
      total,
    };
  } else if (body.action !== "reject") return bad();
  const rejectReason = offer ? null : reasonOf(body.reason);
  if (!offer && !rejectReason) return bad();
  const { count } = await prisma.portalVendorQuote.updateMany({
    where: { id, ownerId, state: "OPEN" },
    data: { state: offer ? "SENT" : "REJECTED", offer, rejectReason },
  });
  return count ? ok({ saved: true }) : conflict();
}

export async function respondToOrder(ownerId: string, id: string, body: Body) {
  const { action, expected, requestId } = body;
  if (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/.test(requestId))
    return bad();
  const order = await prisma.portalVendorOrder.findFirst({
    where: { id, ownerId },
  });
  if (!order) return missing();
  const history = order.history as unknown as History[];
  if (history.some((entry) => entry.requestId === requestId))
    return ok({ saved: true });
  if (expected !== order.state) return conflict();
  const note = reasonOf(body.reason);
  if ((action === "reject" || action === "unreceived") && !note) return bad();
  const now = new Date();
  let state = order.state;
  let label: string;
  const index = stageStates.indexOf(state);
  const replacement =
    action === "replacement" &&
    (state === "SHIPPED" || state === "DONE") &&
    (order.shortages as unknown[]).length > 0 &&
    !order.replacementSentAt;

  if (replacement) {
    label = "Susulan dikirim";
  } else if (state === "NEW" && action === "accept") {
    state = order.dpAmount > 0 ? "DP" : "RECEIVED";
    label = "Pesanan diterima";
  } else if (state === "NEW" && action === "reject") {
    state = "REJECTED";
    label = "Pesanan ditolak";
  } else if (
    state === "DP" &&
    order.dpProofKey &&
    (action === "confirm" || action === "unreceived")
  ) {
    if (action === "confirm") state = "RECEIVED";
    label = action === "confirm" ? "DP dikonfirmasi" : "DP belum masuk";
  } else if (index >= 0 && index < stages.length - 1 && action === "advance") {
    state = stageStates[index + 1];
    label = stages[index + 1];
  } else if (
    state === "SHIPPED" &&
    order.finalAmount > 0 &&
    order.finalProofKey &&
    (action === "confirm" || action === "unreceived")
  ) {
    if (action === "confirm") state = "DONE";
    label =
      action === "confirm" ? "Pelunasan dikonfirmasi" : "Pelunasan belum masuk";
  } else return conflict();

  // Pesanan dari PO (poRef = id VendorOrder) ikut mengubah data PO di sisi PIC.
  const linked = await prisma.vendorOrder.findUnique({
    where: { id: order.poRef },
    select: { poId: true },
  });
  const count = await prisma.$transaction(async (tx) => {
    // Kunci PO lebih dulu, urutannya sama dengan sisi PIC (bayar pelunasan).
    if (linked) await lockPo(tx, linked.poId, true);
    const { count } = await tx.portalVendorOrder.updateMany({
      where: { id, ownerId, state: expected, history: { equals: history } },
      data: {
        state,
        history: [
          ...history,
          {
            action: label,
            at: now.toISOString(),
            requestId,
            ...(note && (action === "reject" || action === "unreceived")
              ? { note }
              : {}),
          },
        ],
        ...(replacement && { replacementSentAt: now }),
        ...(state === "SHIPPED" &&
          expected !== "SHIPPED" && { shippedAt: now }),
      },
    });
    if (!count || !linked) return count;
    // Pembayaran terakhir dikonfirmasi vendor = Lunas di Keuangan PIC:
    // pelunasan, atau DP kalau vendor dibayar penuh di depan.
    if (
      (state === "DONE" && expected === "SHIPPED") ||
      (state === "RECEIVED" && expected === "DP" && order.finalAmount === 0)
    )
      await tx.vendorOrder.updateMany({
        where: { id: order.poRef, paymentStatus: "DP_PAID" },
        data: { paymentStatus: "PAID" },
      });
    // Vendor mulai mengerjakan: pembeli pindah ke Diproduksi.
    if (state === "RECEIVED" && expected !== "RECEIVED")
      await beginProduction(tx, linked.poId);
    return count;
  });
  return count ? ok({ saved: true }) : conflict();
}
