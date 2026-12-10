import { claimDeliveries } from "./claim.js";
import { deliver } from "./deliver.js";
import { classifyDelivery } from "./classify.js";
import { finishDelivery } from "./finish.js";

const POLL_INTERVAL_MS = 1_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWorker(): Promise<void> {
  console.log("[worker] Started");

  while (true) {
    try {
      const deliveries = await claimDeliveries();

      if (deliveries.length === 0) {
        await sleep(POLL_INTERVAL_MS);
        continue;
      }

      console.log(`[worker] Claimed ${deliveries.length} deliveries`);

      await Promise.all(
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
    } catch (error) {
      console.error("[worker] Error:", error);
      await sleep(POLL_INTERVAL_MS);
    }
  }
}
