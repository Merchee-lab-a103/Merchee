import type { Prisma } from "@prisma/client";
import { fail, ok } from "@/lib/api-stub";
import { isRecord } from "@/lib/buyer-variants";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import {
  getWorkflowOrders,
  invalidStage,
  optionsOf,
  packageCount,
  summarizeProducts,
  type WorkflowOrder,
} from "@/lib/po-workflow";
import { arrivalChecklist } from "@/lib/production";
import { prisma } from "@/lib/prisma";

const notFound = () =>
  fail("Bidang atau pesanan tidak ditemukan.", 404, "NOT_FOUND");
type Scope = { poId: string; subsectionId?: string } | { token: string };

/** Satu pembeli di daftar pembagian; juga dipakai export daftar pengambilan. */
export function member(order: WorkflowOrder) {
  return {
    orderId: order.id,
    buyerName: order.fullName,
    claimed: order.claimed,
    claimable:
      order.status === "READY_FOR_PICKUP" || order.status === "PICKED_UP",
    // "Kaos L · Tumbler": varian langsung di belakang nama barang.
    packageSummary: order.items
      .map((item) =>
        [
          `${item.quantity > 1 ? `${item.quantity}× ` : ""}${item.product.name}`,
          ...Object.values(optionsOf(item.selectedOptions)),
        ].join(" "),
      )
      .join(" · "),
  };
}

export async function readDistribution(
  tx: Prisma.TransactionClient,
  poId: string,
) {
  const [orders, sections, rows] = await Promise.all([
    getWorkflowOrders(tx, poId),
    tx.subsection.findMany({
      where: { poId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    arrivalChecklist(tx, poId),
  ]);
  return sections.map((section) => {
    const group = orders.filter((order) => order.subsectionId === section.id);
    const hr: unknown[] = Array.isArray(section.shortageNotes)
      ? section.shortageNotes
      : [];
    const receivedShortages = hr.filter(isRecord).flatMap((s) =>
      typeof s.productName === "string" && typeof s.missingQty === "number"
        ? [
            {
              productId:
                typeof s.productId === "string" ? s.productId : undefined,
              productName: s.productName,
              missingQty: s.missingQty,
              note: typeof s.note === "string" ? s.note : undefined,
            },
          ]
        : [],
    );
    const arrivalShortages = rows.flatMap((row) =>
      row.shortages
        .filter((s) => s.subsectionId === section.id)
        .map((s) => ({
          productId: row.productId,
          productName: row.name,
          missingQty: s.missingQty,
          note: s.note,
        })),
    );
    const shortages = [...arrivalShortages, ...receivedShortages];
    const totals = new Map<string, number>();
    for (const s of arrivalShortages) {
      const key = s.productId;
      totals.set(key, (totals.get(key) ?? 0) + s.missingQty);
    }
    for (const s of receivedShortages) {
      const key = s.productId ?? s.productName;
      totals.set(key, Math.max(totals.get(key) ?? 0, s.missingQty));
    }
    return {
      id: section.id,
      subsectionId: section.id,
      name: section.name,
      hrName: section.hrName,
      hrWhatsapp: section.hrWhatsapp,
      hrAccessToken: section.hrAccessToken,
      // Bidang selesai = semua anggotanya yang sudah lunas sudah mengambil;
      // batal centang membuatnya belum selesai lagi.
      status: group.every((order) => order.claimed || !member(order).claimable)
        ? ("COMPLETED" as const)
        : shortages.length
          ? ("SHORTAGE" as const)
          : ("READY" as const),
      receivedConfirmed: Boolean(section.hrReceivedAt),
      shortageCount: [...totals.values()].reduce((a, b) => a + b, 0),
      shortages,
      claimedCount: group.filter((order) => order.claimed).length,
      totalCount: group.length,
      members: group.map(member),
      packageCount: group.reduce((sum, order) => sum + packageCount(order), 0),
      products: summarizeProducts(group.flatMap((order) => order.items)).map(
        (p) => ({ id: p.productId, name: p.name, qty: p.totalQty }),
      ),
    };
  });
}

export async function readPicDistribution(poId: string, subsectionId?: string) {
  return prisma.$transaction(
    async (tx) => {
      const po = await tx.preOrder.findUnique({ where: { id: poId } });
      if (
        !po ||
        ((po.status !== "CLOSED" || po.currentStep < 5) &&
          po.status !== "COMPLETED")
      )
        return invalidStage();
      // PO umum tidak punya bidang: PIC menandai sendiri tiap pembeli yang mengambil.
      if (po.targetType === "GENERAL") {
        if (subsectionId) return notFound();
        const members = (await getWorkflowOrders(tx, poId)).map(member);
        return ok({
          completedSubsections: 0,
          totalSubsections: 0,
          claimedMembers: members.filter((m) => m.claimed).length,
          totalMembers: members.length,
          subsections: [],
          members,
        });
      }
      const sections = await readDistribution(tx, poId);
      if (subsectionId) {
        const section = sections.find((s) => s.id === subsectionId);
        if (!section) return notFound();
        const { members, name, hrName, hrWhatsapp, shortages } = section;
        return ok({
          subsectionId,
          members,
          name,
          hrName,
          hrWhatsapp,
          shortages,
        });
      }
      return ok({
        completedSubsections: sections.filter((s) => s.status === "COMPLETED")
          .length,
        totalSubsections: sections.length,
        claimedMembers: sections.reduce((sum, s) => sum + s.claimedCount, 0),
        totalMembers: sections.reduce((sum, s) => sum + s.totalCount, 0),
        subsections: sections.map(
          ({
            id,
            name,
            hrName,
            hrWhatsapp,
            hrAccessToken,
            status,
            shortageCount,
            shortages,
            claimedCount,
            totalCount,
          }) => ({
            id,
            name,
            hrName,
            hrWhatsapp,
            hrAccessToken,
            status,
            shortageCount,
            shortages,
            claimedCount,
            totalCount,
          }),
        ),
      });
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function readHr(token: string) {
  return prisma.$transaction(
    async (tx) => {
      const section = await tx.subsection.findUnique({
        where: { hrAccessToken: token },
        include: {
          po: {
            include: { organization: true, pic: { select: { name: true } } },
          },
        },
      });
      const po = section?.po;
      if (
        !section ||
        !po ||
        ((po.status !== "CLOSED" || po.currentStep < 5) &&
          po.status !== "COMPLETED")
      )
        return notFound();
      const detail = (await readDistribution(tx, po.id)).find(
        (s) => s.id === section.id,
      )!;
      return ok({
        organizationName: po.organization.name,
        poTitle: po.title,
        subsectionName: section.name,
        picName: po.pic.name,
        picWhatsapp: po.picWhatsapp ?? "",
        distributionDate: po.distributionDate,
        distributionLocation: po.distributionLocation,
        readOnly: po.status === "COMPLETED",
        receivedConfirmed: detail.receivedConfirmed,
        shortages: detail.shortages,
        shortageCount: detail.shortageCount,
        packageCount: detail.packageCount,
        products: detail.products,
        members: detail.members,
      });
    },
    { isolationLevel: "RepeatableRead" },
  );
}

async function withDistribution(
  scope: Scope,
  run: (
    tx: Prisma.TransactionClient,
    poId: string,
    subsectionId?: string,
  ) => Promise<Response>,
) {
  return prisma.$transaction(async (tx) => {
    const token = "token" in scope ? scope.token : undefined;
    const initial =
      "poId" in scope
        ? scope
        : await tx.subsection.findUnique({
            where: { hrAccessToken: token },
            select: { id: true, poId: true },
          });
    if (!initial) return notFound();
    const { poId } = initial;
    const po = await lockPo(tx, poId, true);
    const subsectionId = "id" in initial ? initial.id : initial.subsectionId;
    if (
      subsectionId &&
      !(await tx.subsection.findFirst({
        where: { id: subsectionId, poId, hrAccessToken: token },
        select: { id: true },
      }))
    )
      return notFound();
    if (!po || po.status === "DRAFT" || po.status === "OPEN")
      return token ? notFound() : invalidStage();
    if (po.status === "COMPLETED") return poCompleted();
    const stage = await tx.preOrder.findUniqueOrThrow({
      where: { id: poId },
      select: { currentStep: true },
    });
    if (stage.currentStep < 5) return token ? notFound() : invalidStage();
    return run(tx, poId, subsectionId);
  });
}

export function recordReceipt(scope: Scope, body?: unknown) {
  return withDistribution(scope, async (tx, poId, subsectionId) => {
    if (!subsectionId) return notFound();
    const section = await tx.subsection.findUniqueOrThrow({
      where: { id: subsectionId },
    });
    const shortages: {
      productId: string;
      productName: string;
      missingQty: number;
      note?: string;
    }[] = [];
    if ("token" in scope) {
      if (
        !isRecord(body) ||
        (body.status !== "RECEIVED" && body.status !== "SHORTAGE") ||
        (body.shortages !== undefined && !Array.isArray(body.shortages)) ||
        (body.status === "SHORTAGE") !==
          Boolean((body.shortages as unknown[] | undefined)?.length)
      )
        return fail("Konfirmasi penerimaan tidak valid.");
      const orders = await getWorkflowOrders(tx, poId);
      const products = summarizeProducts(
        orders
          .filter((o) => o.subsectionId === subsectionId)
          .flatMap((o) => o.items),
      );
      for (const value of body.shortages ?? []) {
        if (
          !isRecord(value) ||
          typeof value.missingQty !== "number" ||
          !Number.isInteger(value.missingQty) ||
          value.missingQty <= 0 ||
          (value.note !== undefined && typeof value.note !== "string")
        )
          return fail("Laporan kekurangan tidak valid.");
        const product = products.find((p) => p.productId === value.productId);
        if (
          !product ||
          product.totalQty < value.missingQty ||
          shortages.some((s) => s.productId === product.productId)
        )
          return fail("Laporan kekurangan tidak sesuai pesanan bidang.");
        shortages.push({
          productId: product.productId,
          productName: product.name,
          missingQty: value.missingQty,
          ...(typeof value.note === "string" && value.note.trim()
            ? { note: value.note.trim() }
            : {}),
        });
      }
    }
    const status =
      section.distributionStatus === "COMPLETED" || !shortages.length
        ? "COMPLETED"
        : "SHORTAGE";
    await tx.subsection.update({
      where: { id: subsectionId },
      data: {
        hrReceivedAt: section.hrReceivedAt ?? new Date(),
        distributionStatus: status,
        ...(shortages.length ? { shortageNotes: shortages } : {}),
      },
    });
    // PIC "Tandai sudah semua": semua anggota yang sudah lunas ikut diambil.
    const updatedCount =
      "token" in scope ? 0 : await setClaimed(tx, { poId, subsectionId }, true);
    return ok({
      status,
      receiptStatus: shortages.length ? "SHORTAGE" : "RECEIVED",
      shortages,
      updatedCount,
      financeOpened:
        "token" in scope ? false : await openFinanceIfDone(tx, poId),
    });
  });
}

export function updateClaim(
  scope: Scope,
  orderId: string | null,
  body?: unknown,
) {
  const claimed = orderId ? (isRecord(body) ? body.claimed : undefined) : true;
  if (typeof claimed !== "boolean")
    return Promise.resolve(fail("Status diambil tidak valid."));
  return withDistribution(scope, async (tx, poId, subsectionId) => {
    if ("token" in scope) {
      const section = await tx.subsection.findUniqueOrThrow({
        where: { id: subsectionId },
      });
      if (!section.hrReceivedAt) return invalidStage();
    }
    // HR hanya untuk bidangnya; PIC boleh semua pesanan di PO-nya, termasuk
    // pesanan tanpa bidang di PO umum.
    const where = {
      id: orderId ?? undefined,
      poId,
      ...(subsectionId && { subsectionId }),
    };
    if (orderId) {
      const order = await tx.order.findFirst({
        where,
        select: { status: true, claimed: true },
      });
      if (!order) return notFound();
      if (order.status !== "READY_FOR_PICKUP" && order.status !== "PICKED_UP")
        return invalidStage();
    }
    const updatedCount = await setClaimed(tx, where, claimed);
    return ok({
      claimed,
      updatedCount,
      financeOpened:
        claimed && updatedCount > 0 && (await openFinanceIfDone(tx, poId)),
    });
  });
}

/**
 * PO staff: Keuangan terbuka (tahap 6) begitu semua bidang selesai. Tahapnya
 * tidak mundur walau centang dibatalkan lagi. `true` kalau baru terbuka sekarang.
 */
async function openFinanceIfDone(tx: Prisma.TransactionClient, poId: string) {
  const po = await tx.preOrder.findUniqueOrThrow({
    where: { id: poId },
    select: { targetType: true },
  });
  if (po.targetType === "GENERAL") return false;
  const sections = await readDistribution(tx, poId);
  if (!sections.every((s) => s.status === "COMPLETED")) return false;
  const { count } = await tx.preOrder.updateMany({
    where: { id: poId, currentStep: { lt: 6 } },
    data: { currentStep: 6 },
  });
  return count > 0;
}

/** Ubah status diambil pesanan yang cocok `where`, beserta riwayat statusnya. */
async function setClaimed(
  tx: Prisma.TransactionClient,
  where: Prisma.OrderWhereInput,
  claimed: boolean,
) {
  const at = new Date();
  const status = claimed ? "PICKED_UP" : "READY_FOR_PICKUP";
  const changed = await tx.order.updateManyAndReturn({
    where: {
      ...where,
      claimed: !claimed,
      status: claimed ? "READY_FOR_PICKUP" : "PICKED_UP",
    },
    data: { claimed, claimedAt: claimed ? at : null, status },
    select: { id: true },
  });
  if (changed.length)
    await tx.orderStatusHistory.createMany({
      data: changed.map(({ id }) => ({ orderId: id, status, createdAt: at })),
    });
  return changed.length;
}
