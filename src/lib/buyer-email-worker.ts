import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import {
  mailEnabled,
  reminderDay,
  type BuyerMessage,
} from "@/lib/buyer-notifications";

const maxAttempts = 5;
const host = process.env.MERCHEE_MAILPIT_HOST || "127.0.0.1";
const port =
  host === "mailpit" ? 1025 : Number(process.env.MERCHEE_MAILPIT_PORT || 1025);

async function run() {
  if (!mailEnabled())
    throw new Error("Set MERCHEE_MAILPIT_ENABLED=true to start this worker.");
  if (host !== "127.0.0.1" && host !== "mailpit")
    throw new Error("Invalid Mailpit host.");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid Mailpit port.");
  const smtp = nodemailer.createTransport({
    host,
    port,
    secure: false,
    ignoreTLS: true,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  });
  async function sendNext() {
    const now = new Date();
    const available = {
      OR: [
        { state: "QUEUED", nextAttemptAt: { lte: now } },
        { state: "SENDING", leaseUntil: { lte: now } },
      ],
    };
    const candidate = await prisma.buyerEmail.findFirst({
      where: available,
      orderBy: [{ nextAttemptAt: "asc" }, { key: "asc" }],
    });
    if (!candidate) return false;
    const leaseUntil = new Date(+now + 60_000);
    const { count } = await prisma.buyerEmail.updateMany({
      where: { key: candidate.key, ...available },
      data: { state: "SENDING", leaseUntil },
    });
    if (!count) return true;
    const where = { key: candidate.key, state: "SENDING", leaseUntil };
    if (candidate.kind === "REMINDER") {
      const order = await prisma.order.findUnique({
        where: { id: candidate.orderId },
        select: { status: true, po: { select: { status: true } } },
      });
      if (
        order?.status !== "UNPAID" ||
        order.po.status === "COMPLETED" ||
        !candidate.key.endsWith(":" + reminderDay())
      ) {
        await prisma.buyerEmail.updateMany({
          where,
          data: { state: "SKIPPED", leaseUntil: null },
        });
        return true;
      }
    }
    const message = candidate.payload as BuyerMessage;
    try {
      await smtp.sendMail({
        ...message,
        from: "Merchee <notifikasi@merchee.test>",
        envelope: { from: "notifikasi@merchee.test", to: [message.to] },
        messageId: `<${createHash("sha256").update(candidate.key).digest("hex")}@merchee.test>`,
      });
    } catch (error) {
      const attempts = candidate.attempts + 1;
      console.error(
        "Mailpit SMTP delivery failed",
        candidate.kind,
        candidate.orderId,
        error instanceof Error && "code" in error ? error.code : "SMTP_ERROR",
      );
      await prisma.buyerEmail.updateMany({
        where,
        data: {
          state: attempts >= maxAttempts ? "FAILED" : "QUEUED",
          attempts,
          leaseUntil: null,
          nextAttemptAt: new Date(Date.now() + 15_000 * 2 ** (attempts - 1)),
        },
      });
      return true;
    }
    await prisma.buyerEmail.updateMany({
      where,
      data: { state: "SENT", sentAt: new Date(), leaseUntil: null },
    });
    return true;
  }

  for (;;) {
    try {
      while (await sendNext()) {
        /* drain eligible messages */
      }
    } catch (error) {
      console.error(
        "Buyer email queue unavailable",
        error instanceof Error ? error.name : "UNKNOWN",
      );
    }
    await delay(2000, undefined, { ref: false });
  }
}

const workerState = globalThis as typeof globalThis & {
  mercheeBuyerEmailWorker?: Promise<void>;
};

export function startBuyerEmailWorker() {
  if (!mailEnabled() || workerState.mercheeBuyerEmailWorker) return;
  workerState.mercheeBuyerEmailWorker = run().catch((error) => {
    console.error("Buyer email worker could not start", error);
    delete workerState.mercheeBuyerEmailWorker;
  });
}
