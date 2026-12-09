import { log } from "console";
import { claimDeliveries } from "./claim.js";
import { deliver } from "./deliver.js";
import { finishSuccess } from "./finish.js";

const POLL_INTERVAL_MS = 1_000; // underscore is purely for human readability. same as 1000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWorker(): Promise<void> {
  console.log("[worker] started");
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

          if (
            result.kind === "HTTP_RESPONSE" &&
            result.status >= 200 &&
            result.status < 300
          ) {
            const finished = await finishSuccess({
              deliveryId: delivery.id,
              claimCount: delivery.claimCount,
              httpStatus: result.status,
              durationMs,
            });
            console.log(
              `[worker] Delivery ${delivery.id}:`,
              finished ? "SUCCEEDED" : "STALE",
            );
            return;
          }

          console.log(`[worker] Delivery ${delivery.id}`, result);
        }),
      );
    } catch (error) {
      console.error("[worker] Error:", error);
      await sleep(POLL_INTERVAL_MS);
    }
  }
}
