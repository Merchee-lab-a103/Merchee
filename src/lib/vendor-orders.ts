import { Prisma, type VendorOrder } from "@prisma/client";
import { fail, ok } from "@/lib/api-stub";
import type { VendorBankAccount } from "@/lib/api/types";
import { isRecord } from "@/lib/buyer-variants";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import { verifyAsset } from "@/lib/uploaded-assets";
import {
  getWorkflowOrders,
  invalidStage,
  moveOrders,
  summarizeProducts,
  vendorKey,
  vendorOrderId,
} from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";

type VendorItem = {
  productId: string;
  productName: string;
  qty: number;
  costPerPiece: number;
  subtotal: number;
};
type Group = {
  key: string;
  vendorId: string | null;
  vendorName: string;
  vendorSource: string | null;
  paymentScheme: VendorOrder["paymentScheme"];
  account: string | null;
  items: Map<string, VendorItem>;
  lines: Awaited<ReturnType<typeof getWorkflowOrders>>[number]["items"];
};

export function bankDetails(value: unknown): VendorBankAccount | null {
  if (typeof value === "string") {
    const m = value.trim().match(/^(\S+)\s+([\d -]+)\s+a\.n\.\s+(.+)$/i);
    return m
      ? {
          providerCode: m[1],
          accountNumber: m[2].trim(),
          accountName: m[3].trim(),
        }
      : null;
  }
  if (!isRecord(value)) return null;
  const { providerCode, accountNumber, accountName } = value;
  if (
    [providerCode, accountNumber, accountName].some(
      (part) => typeof part !== "string" || !part.trim() || part.length > 120,
    )
  )
    return null;
  return {
    providerCode: (providerCode as string).trim(),
    accountNumber: (accountNumber as string).trim(),
    accountName: (accountName as string).trim(),
  };
}

export async function getVendorOrders(
  tx: Prisma.TransactionClient,
  poId: string,
) {
  const [orders, saved] = await Promise.all([
    getWorkflowOrders(tx, poId),
    tx.vendorOrder.findMany({ where: { poId }, orderBy: { id: "asc" } }),
  ]);
  const groups = new Map<string, Group>();
  let missingAssignment = false;
  for (const line of orders.flatMap(({ items }) => items)) {
    const p = line.product;
    const name = (p.vendor?.name ?? p.vendorName)?.trim();
    if (!name) {
      missingAssignment = true;
      continue;
    }
    const source = p.vendorSource ?? p.vendor?.category ?? null;
    const key = vendorKey(p.vendorId, name, source);
    const kind = source?.trim().toLowerCase();
    const group: Group = groups.get(key) ?? {
      key,
      vendorId: p.vendorId,
      vendorName: name,
      vendorSource: source,
      paymentScheme:
        kind === "toko online"
          ? "ONLINE_STORE"
          : kind === "vendor merchee" || kind === "konveksi"
            ? "DP_50"
            : "FULL",
      account: p.vendor?.bankAccount ?? null,
      items: new Map(),
      lines: [],
    };
    const item = group.items.get(p.id) ?? {
      productId: p.id,
      productName: p.name,
      qty: 0,
      costPerPiece: p.costPerPiece,
      subtotal: 0,
    };
    item.qty += line.quantity;
    item.subtotal += line.quantity * p.costPerPiece;
    group.items.set(p.id, item);
    group.lines.push(line);
    groups.set(key, group);
  }
  const result = [...groups.values()]
    .map((group) => {
      const legacy = saved.filter(
        (record) =>
          !record.vendorKey &&
          (group.vendorId
            ? record.vendorId === group.vendorId
            : !record.vendorId &&
              record.vendorName.trim().toLowerCase() ===
                group.vendorName.toLowerCase() &&
              [...groups.values()].filter(
                (other) =>
                  !other.vendorId &&
                  other.vendorName.toLowerCase() ===
                    group.vendorName.toLowerCase(),
              ).length === 1),
      );
      const record =
        saved.find((row) => row.vendorKey === group.key) ??
        (legacy.length === 1 ? legacy[0] : undefined);
      const items = Array.isArray(record?.itemsSnapshot)
        ? (record.itemsSnapshot as unknown as VendorItem[])
        : [...group.items.values()];
      const totalCost = record?.itemsSnapshot
        ? record.totalCost
        : items.reduce((sum, item) => sum + item.subtotal, 0);
      const paymentScheme =
        record?.sendStatus === "SENT"
          ? record.paymentScheme
          : group.paymentScheme;
      return {
        group,
        record,
        view: {
          id: record?.id ?? vendorOrderId(poId, group.key),
          vendorName: group.vendorName,
          vendorSource: group.vendorSource,
          paymentScheme,
          sendStatus: record?.sendStatus ?? "NOT_SENT",
          sentAt: record?.sentAt ?? null,
          paymentStatus: record?.paymentStatus ?? "UNPAID",
          bankAccount: bankDetails(
            record?.bankAccountDetails ?? record?.bankAccount ?? group.account,
          ),
          items,
          totalCost,
          payNowAmount:
            paymentScheme === "DP_50" ? Math.ceil(totalCost / 2) : totalCost,
          proofUrl: record?.dpProofUrl ?? null,
          finalProofUrl: record?.finalProofUrl ?? null,
        },
      };
    })
    .sort(
      (a, b) =>
        a.view.vendorName.localeCompare(b.view.vendorName, "id") ||
        a.view.id.localeCompare(b.view.id),
    );
  return { result, missingAssignment };
}

export const allSent = ({
  result,
  missingAssignment,
}: Awaited<ReturnType<typeof getVendorOrders>>) =>
  !missingAssignment &&
  result.length > 0 &&
  result.every(({ view }) => view.sendStatus === "SENT");

const missing = () => fail("Pesanan vendor tidak ditemukan.", 404, "NOT_FOUND");

export async function sendVendor(
  poId: string,
  vendorId: string,
  ownerId: string,
  body: unknown,
) {
  if (!isRecord(body)) return fail("Data kiriman tidak valid.");
  const proofUrl = body.proofUrl;
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po) return missing();
    if (po.status === "COMPLETED") return poCompleted();
    if (po.status !== "CLOSED") return invalidStage();
    const data = await getVendorOrders(tx, poId);
    const match = data.result.find(({ view }) => view.id === vendorId);
    if (!match) return missing();
    if (match.view.sendStatus === "SENT") {
      if (match.view.proofUrl !== proofUrl) return invalidStage();
      return ok({ allVendorsSent: allSent(data), sentAt: match.view.sentAt });
    }
    const { group, view, record } = match;
    const bank = bankDetails(body.bankAccount) ?? view.bankAccount;
    if (
      typeof proofUrl !== "string" ||
      !(await verifyAsset(tx, proofUrl, ownerId, poId, "VENDOR_PROOF")) ||
      (view.paymentScheme !== "ONLINE_STORE" && !bank) ||
      view.items.some((item) => item.costPerPiece <= 0)
    )
      return fail(
        "Lengkapi modal, rekening, dan bukti pembayaran vendor.",
        409,
        "VENDOR_ORDER_INCOMPLETE",
      );
    if (view.totalCost > 2147483647)
      return fail("Total biaya vendor terlalu besar.");
    const now = new Date();
    const payload = {
      vendorId: group.vendorId,
      vendorName: view.vendorName,
      vendorKey: group.key,
      vendorType:
        view.paymentScheme === "DP_50"
          ? ("MAIN_VENDOR" as const)
          : view.paymentScheme === "FULL"
            ? ("OTHER_VENDOR" as const)
            : ("ONLINE_STORE" as const),
      paymentScheme: view.paymentScheme,
      totalCost: view.totalCost,
      dpAmount: view.paymentScheme === "DP_50" ? view.payNowAmount : 0,
      itemsSnapshot: view.items,
      bankAccountDetails: bank ?? Prisma.DbNull,
      dpProofUrl: proofUrl,
      sentAt: now,
      sendStatus: "SENT" as const,
      paymentStatus:
        view.paymentScheme === "DP_50"
          ? ("DP_PAID" as const)
          : ("PAID" as const),
    };
    if (record)
      await tx.vendorOrder.update({ where: { id: record.id }, data: payload });
    else
      await tx.vendorOrder.create({ data: { id: vendorId, poId, ...payload } });
    match.view.sendStatus = "SENT";
    const allVendorsSent = allSent(data);
    if (allVendorsSent) {
      await tx.preOrder.updateMany({
        where: { id: poId, currentStep: { lt: 4 } },
        data: { currentStep: 4 },
      });
      await moveOrders(tx, poId, ["PAID"], "SENT_TO_VENDOR", now);
    }
    return ok({ allVendorsSent, sentAt: now });
  });
}

export async function payVendor(
  poId: string,
  vendorOrderId: string,
  ownerId: string,
  body: unknown,
) {
  if (!isRecord(body) || typeof body.finalProofUrl !== "string")
    return fail("Bukti pelunasan wajib diisi.");
  const { finalProofUrl } = body;
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po) return missing();
    if (po.status === "COMPLETED") return poCompleted();
    if (po.status !== "CLOSED") return invalidStage();
    const record = await tx.vendorOrder.findUnique({
      where: { id: vendorOrderId, poId },
    });
    if (!record) return missing();
    if (
      record.paymentStatus === "PAID" &&
      record.finalProofUrl === finalProofUrl
    )
      return ok({ vendorOrderId, paymentStatus: "PAID", finalProofUrl });
    if (
      record.sendStatus !== "SENT" ||
      record.paymentStatus !== "DP_PAID" ||
      record.paymentScheme !== "DP_50"
    )
      return invalidStage();
    if (!(await verifyAsset(tx, finalProofUrl, ownerId, poId, "VENDOR_PROOF")))
      return fail("Bukti pelunasan tidak valid.");
    await tx.vendorOrder.update({
      where: { id: vendorOrderId },
      data: { finalProofUrl, paymentStatus: "PAID" },
    });
    return ok({ vendorOrderId, paymentStatus: "PAID", finalProofUrl });
  });
}

export function vendorSpec(group: Group) {
  return summarizeProducts(group.lines);
}
