import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "./app.js";

const SIGNING_SECRET = "test-signing-secret";

function createSignature(timestamp: string, body: string): string {
  return createHmac("sha256", SIGNING_SECRET)
    .update(`${timestamp}.`)
    .update(Buffer.from(body))
    .digest("hex");
}

function createEnvelope(id: string) {
  return {
    id,
    eventType: "test.event",
    payload: { message: "Hello Relaybox" },
    createdAt: "2026-12-11T10:00:00.000Z",
  };
}

describe("mock receiver webhook", () => {
  it("rejects a request whose body does not match its signature", async () => {
    const eventId = randomUUID();
    const timestamp = "1797030000";

    const signedBody = JSON.stringify(createEnvelope(eventId));

    const modifiedBody = JSON.stringify({
      ...createEnvelope(eventId),
      payload: { message: "Tampered payload" },
    });

    const signature = createSignature(timestamp, signedBody);

    const response = await request(app)
      .post("/webhook")
      .set("Content-Type", "application/json")
      .set("Relaybox-Event-Id", eventId)
      .set("Relaybox-Timestamp", timestamp)
      .set("Relaybox-Signature", `sha256=${signature}`)
      .send(modifiedBody);

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("Invalid signature");
  });

  it("processes duplicate event IDs only once", async () => {
    const eventId = randomUUID();
    const timestamp = "1797030000";
    const body = JSON.stringify(createEnvelope(eventId));
    const signature = createSignature(timestamp, body);

    const sendWebhook = () =>
      request(app)
        .post("/webhook")
        .set("Content-Type", "application/json")
        .set("Relaybox-Event-Id", eventId)
        .set("Relaybox-Timestamp", timestamp)
        .set("Relaybox-Signature", `sha256=${signature}`)
        .send(body);

    const firstResponse = await sendWebhook();

    expect(firstResponse.status).toBe(200);
    expect(firstResponse.body.duplicate).toBe(false);

    const secondResponse = await sendWebhook();

    expect(secondResponse.status).toBe(200);
    expect(secondResponse.body.duplicate).toBe(true);
  });
});
