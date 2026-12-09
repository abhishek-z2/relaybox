import type { ClaimedDelivery } from "./claim.js";

const HTTP_TIMEOUT_MS = 10_000;

export type DeliveryResult =
  | {
      kind: "HTTP_RESPONSE";
      status: number;
      retryAfter: string | null;
    }
  | {
      kind: "NETWORK_ERROR";
      error: string;
    };

export async function deliver(
  delivery: ClaimedDelivery,
): Promise<DeliveryResult> {
  try {
    const response = await fetch(delivery.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        eventType: delivery.eventType,
        payload: delivery.payload,
      }),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      redirect: "manual", // by default, fetch follows redirects
    });

    return {
      kind: "HTTP_RESPONSE",
      status: response.status,
      retryAfter: response.headers.get("retry-after"),
    };
  } catch (error) {
    return {
      kind: "NETWORK_ERROR",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
