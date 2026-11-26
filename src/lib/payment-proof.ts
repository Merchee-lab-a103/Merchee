export const paymentProofMaxBytes = 5 * 1024 * 1024;
export const paymentProofAccept = "image/jpeg,image/png";

export function canSubmitPaymentProof(status: string) {
  return status === "UNPAID" || status === "REJECTED";
}

export function hasPaymentDeadlinePassed(
  deadline: Date | null,
  now = Date.now(),
) {
  return deadline !== null && deadline.getTime() <= now;
}

export function paymentProofPath(orderId: string) {
  return `/api/orders/${encodeURIComponent(orderId)}/payment-proof`;
}
