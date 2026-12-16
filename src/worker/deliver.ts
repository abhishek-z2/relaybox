import { createHmac } from "node:crypto";
import type { ClaimedDelivery } from "./claim.js";
import { Agent, fetch } from "undici";
import { createPinnedLookup, resolveAndValidate } from "../lib/ssrf.js";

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

  let dispatcher: Agent | undefined;
  try {
    const url = new URL(delivery.endpointUrl);
    const addresses = await resolveAndValidate(url);
    dispatcher = new Agent({
      connect: {
        lookup: createPinnedLookup(addresses),
      },
    });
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
      dispatcher,
    });

    return {
      kind: "HTTP_RESPONSE",
      status: response.status,
      retryAfter: response.headers.get("retry-after"),
    };
  } catch (error) {
    const cause =
      error instanceof Error && error.cause instanceof Error
        ? error.cause.message
        : undefined;

    return {
      kind: "NETWORK_ERROR",
      error:
        error instanceof Error
          ? cause
            ? `${error.message}: ${cause}`
            : error.message
          : String(error),
    };
  } finally {
    if (dispatcher) {
      await dispatcher.close().catch(() => undefined);
    }
  }
}
