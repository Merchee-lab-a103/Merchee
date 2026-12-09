export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.MERCHEE_MAILPIT_ENABLED !== "true"
  )
    return;

  const { startBuyerEmailWorker } = await import("./lib/buyer-email-worker");
  startBuyerEmailWorker();
}
