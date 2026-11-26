import { redirect } from "next/navigation";

import { getServerSession } from "@/lib/auth-session";
import { getBuyerOrder } from "@/lib/buyer-orders";
import {
  canSubmitPaymentProof,
  hasPaymentDeadlinePassed,
} from "@/lib/payment-proof";
import { prisma } from "@/lib/prisma";

import { PaymentForm } from "./payment-form";

export default async function PaymentPage({
  params,
}: PageProps<"/po/[slug]/bayar">) {
  const { slug } = await params;
  const buyerPath = `/po/${encodeURIComponent(slug)}`;
  const session = await getServerSession();
  if (!session?.user)
    redirect(`/login?callbackUrl=${encodeURIComponent(`${buyerPath}/bayar`)}`);

  const order = await getBuyerOrder(slug, session.user.id);
  if (!order) redirect(buyerPath);
  const orderPath = `${buyerPath}/pesanan`;
  if (!canSubmitPaymentProof(order.status)) redirect(orderPath);
  const deadline = order.po.orderDeadline;

  const methods = await prisma.paymentMethod.findMany({
    where: { po: { publicSlug: slug } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      providerCode: true,
      accountName: true,
      accountNumber: true,
      qrUrl: true,
    },
  });

  return (
    <PaymentForm
      orderId={order.id}
      orderPath={orderPath}
      total={order.totalAmount}
      deadline={deadline?.toISOString() ?? null}
      deadlinePassed={hasPaymentDeadlinePassed(deadline)}
      status={order.status}
      revision={order.proofUploadedAt?.toISOString() ?? ""}
      rejectionReason={order.rejectionReason}
      previousMethodId={order.paymentMethodId}
      methods={methods}
    />
  );
}
