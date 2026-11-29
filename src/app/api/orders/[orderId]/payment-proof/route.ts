import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api-stub";
import { requireAuth, requireOrderOwner } from "@/lib/auth-session";
import {
  canSubmitPaymentProof,
  paymentProofMaxBytes,
} from "@/lib/payment-proof";
import { isProofKey } from "@/lib/payment-proof-reference";
import {
  readProofImage,
  removeProofImage,
  saveProofImage,
  validateProofImage,
} from "@/lib/payment-proof-storage";
import { prisma } from "@/lib/prisma";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";

type ProofContext = RouteContext<"/api/orders/[orderId]/payment-proof">;
const maxRequestBytes = paymentProofMaxBytes + 64 * 1024;
const invalidImage = "Unggah gambar JPG atau PNG, maksimal 5 MB.";

export async function GET(_req: NextRequest, { params }: ProofContext) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) return errorResponse!;

  const { orderId } = await params;
  const userId = session.user.id;
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      OR: [
        { buyerId: userId },
        { po: { picId: userId, pic: { roles: { has: "PIC" } } } },
      ],
    },
    select: { proofImageUrl: true },
  });
  if (!order || !isProofKey(order.proofImageUrl))
    return fail("Bukti transfer tidak ditemukan.", 404, "NOT_FOUND");

  try {
    const { data, contentType } = await readProofImage(
      orderId,
      order.proofImageUrl,
    );
    return new Response(data, {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(data.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return fail("Bukti transfer tidak ditemukan.", 404, "NOT_FOUND");
    console.error("Failed to read payment proof", orderId, error);
    return fail(
      "Bukti transfer belum bisa dibuka. Coba lagi.",
      503,
      "PROOF_STORAGE_UNAVAILABLE",
    );
  }
}

export async function POST(req: NextRequest, { params }: ProofContext) {
  const { orderId } = await params;
  const { order, errorResponse } = await requireOrderOwner(orderId);
  if (errorResponse || !order) return errorResponse!;

  const origin = req.headers.get("origin");
  const expectedOrigin = new URL(process.env.BETTER_AUTH_URL || req.url).origin;
  if (origin && origin !== expectedOrigin)
    return fail("Permintaan tidak diizinkan.", 403, "FORBIDDEN");

  const po = await prisma.preOrder.findUnique({
    where: { id: order.poId },
    select: { status: true },
  });
  if (po?.status === "COMPLETED") return poCompleted();

  const pending = (uploadedAt: Date | null) =>
    ok({ orderId, status: "PENDING_VERIFICATION", uploadedAt });
  const conflict = () =>
    fail(
      "Status pembayaran sudah berubah. Buka ulang pesanan kamu.",
      409,
      "PAYMENT_CHANGED",
    );

  if (
    order.status === "PENDING_VERIFICATION" &&
    isProofKey(order.proofImageUrl)
  )
    return pending(order.proofUploadedAt);
  if (!canSubmitPaymentProof(order.status)) return conflict();

  const contentType = req.headers.get("content-type");
  if (!contentType?.startsWith("multipart/form-data;") || !req.body)
    return fail(invalidImage, 400, "INVALID_PROOF");
  if (Number(req.headers.get("content-length")) > maxRequestBytes)
    return fail(invalidImage, 413, "PROOF_TOO_LARGE");

  let size = 0;
  let exceededLimit = false;
  const limitedBody = req.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > maxRequestBytes) {
          exceededLimit = true;
          controller.error(new Error("Payment proof request limit exceeded."));
        } else controller.enqueue(chunk);
      },
    }),
  );
  const form = await new Response(limitedBody, {
    headers: { "Content-Type": contentType },
  })
    .formData()
    .catch(() => null);
  if (exceededLimit) return fail(invalidImage, 413, "PROOF_TOO_LARGE");
  if (!form) return fail(invalidImage, 400, "INVALID_PROOF");

  if (
    form.get("status") !== order.status ||
    form.get("revision") !== (order.proofUploadedAt?.toISOString() ?? "")
  )
    return conflict();

  const methodId = form.get("paymentMethodId");
  if (
    typeof methodId !== "string" ||
    !(await prisma.paymentMethod.findUnique({
      where: { id: methodId, poId: order.poId },
      select: { id: true },
    }))
  )
    return fail(
      "Pilih metode pembayaran untuk PO ini.",
      400,
      "INVALID_PAYMENT_METHOD",
    );

  const [file, ...extraFiles] = form.getAll("proof");
  if (!(file instanceof File) || extraFiles.length)
    return fail(invalidImage, 400, "INVALID_PROOF");
  if (file.size > paymentProofMaxBytes)
    return fail(invalidImage, 413, "PROOF_TOO_LARGE");

  const image = await validateProofImage(file);
  if (!image) return fail(invalidImage, 400, "INVALID_PROOF");

  let key: string;
  try {
    key = await saveProofImage(orderId, image);
  } catch (error) {
    console.error("Failed to store payment proof", orderId, error);
    return fail(
      "Bukti belum tersimpan. Coba lagi.",
      503,
      "PROOF_STORAGE_UNAVAILABLE",
    );
  }

  const uploadedAt = new Date();
  try {
    const changed = await prisma.$transaction(async (tx) => {
      const currentPo = await lockPo(tx, order.poId);
      if (currentPo?.status === "COMPLETED") return "completed";
      if (!currentPo) return false;
      const { count } = await tx.order.updateMany({
        where: {
          id: orderId,
          buyerId: order.buyerId,
          status: order.status,
          proofImageUrl: order.proofImageUrl,
          proofUploadedAt: order.proofUploadedAt,
        },
        data: {
          paymentMethodId: methodId,
          proofImageUrl: key,
          proofUploadedAt: uploadedAt,
          rejectionReason: null,
          status: "PENDING_VERIFICATION",
        },
      });
      if (!count) return false;

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          status: "PENDING_VERIFICATION",
          createdAt: uploadedAt,
          note:
            order.status === "REJECTED"
              ? `Bukti diunggah ulang.${order.rejectionReason ? ` Alasan penolakan sebelumnya: ${order.rejectionReason}` : ""}`
              : null,
        },
      });
      return true;
    });
    if (changed === true) return pending(uploadedAt);

    await removeProofImage(orderId, key).catch((error) => {
      console.error(
        "Failed to clean up concurrent proof upload",
        orderId,
        error,
      );
    });
    if (changed === "completed") return poCompleted();
    const current = await prisma.order.findUnique({
      where: { id: orderId, buyerId: order.buyerId },
      select: { status: true, proofImageUrl: true, proofUploadedAt: true },
    });
    return current?.status === "PENDING_VERIFICATION" &&
      isProofKey(current.proofImageUrl)
      ? pending(current.proofUploadedAt)
      : conflict();
  } catch (error) {
    // Keep the file when the transaction outcome is unknown.
    console.error("Failed to record payment proof upload", orderId, error);
    return fail(
      "Bukti belum bisa dikonfirmasi. Coba lagi.",
      503,
      "PROOF_SAVE_FAILED",
    );
  }
}
