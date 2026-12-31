import { claimDeliveries } from "./claim.js";
import { deliver } from "./deliver.js";
import { classifyDelivery } from "./classify.js";
import { finishDelivery } from "./finish.js";

const POLL_INTERVAL_MS = 1_000;

let isShuttingDown = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function handleShutdown(signal: NodeJS.Signals): void {
  if (isShuttingDown) return;

  isShuttingDown = true;
  console.log(`[worker] Received ${signal}. Shutting down...`);
}

export async function runWorker(): Promise<void> {
  console.log("[worker] Started");

  process.on("SIGTERM", handleShutdown);
  process.on("SIGINT", handleShutdown);

  try {
    while (!isShuttingDown) {
      try {
        const deliveries = await claimDeliveries();

        if (deliveries.length === 0) {
          if (!isShuttingDown) {
            await sleep(POLL_INTERVAL_MS);
          }
          continue;
        }

        console.log(`[worker] Claimed ${deliveries.length} deliveries`);

        const results = await Promise.allSettled(
          deliveries.map(async (delivery) => {
            const startedAt = Date.now();

            const result = await deliver(delivery);
            const durationMs = Date.now() - startedAt;

            const classification = classifyDelivery(result);

            const finished = await finishDelivery({
              deliveryId: delivery.id,
              claimCount: delivery.claimCount,
              classification,
              durationMs,
            });

            if (!finished) {
              console.log(`[worker] Delivery ${delivery.id}: STALE`);
              return;
            }

            console.log(
              `[worker] Delivery ${delivery.id}: ${classification.kind}`,
            );
          }),
        );

        for (const result of results) {
          if (result.status === "rejected") {
            console.error(
              "[worker] Delivery processing failed:",
              result.reason,
            );
          }
        }
      } catch (error) {
        console.error("[worker] Error:", error);

        if (!isShuttingDown) {
          await sleep(POLL_INTERVAL_MS);
        }
      }
    }
  } finally {
    process.off("SIGTERM", handleShutdown);
    process.off("SIGINT", handleShutdown);

    console.log("[worker] Shutdown complete");
  }
}
