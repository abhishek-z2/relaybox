import { createHmac } from "node:crypto";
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
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const envelope = {
    id: delivery.eventId,
    eventType: delivery.eventType,
    payload: delivery.payload,
    createdAt: delivery.eventCreatedAt.toISOString(),
  };
  const rawBody = JSON.stringify(envelope);

  const signature = createHmac("sha256", delivery.signingSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  try {
    const response = await fetch(delivery.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Relaybox-Event-Id": delivery.eventId,
        "Relaybox-Timestamp": timestamp,
        "Relaybox-Signature": `sha256=${signature}`,
      },
      body: rawBody,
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
