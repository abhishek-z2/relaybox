import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import mockReceiver from "../mock-receiver/app.js";
import { deliver } from "./deliver.js";
import type { ClaimedDelivery } from "./claim.js";

let server: Server;
let baseUrl: string;

const makeDelivery = (path: string): ClaimedDelivery => ({
  id: "test-delivery",
  claimCount: 1,
  eventId: "test-event",
  eventType: "test.event",
  payload: { message: "Hello Relaybox" },
  eventCreatedAt: new Date("2026-12-11T10:00:00.000Z"),
  endpointUrl: `${baseUrl}${path}`,
  signingSecret: "test-signing-secret",
});
beforeAll(async () => {
  server = mockReceiver.listen(0);

  await new Promise<void>((resolve) => {
    server.once("listening", resolve);
  });

  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
});

describe("deliver", () => {
  it("handles HTTP 200", async () => {
    const result = await deliver(makeDelivery("/200"));

    expect(result).toEqual({
      kind: "HTTP_RESPONSE",
      status: 200,
      retryAfter: null,
    });
  });

  it("handles HTTP 500", async () => {
    const result = await deliver(makeDelivery("/500"));

    expect(result).toMatchObject({
      kind: "HTTP_RESPONSE",
      status: 500,
    });
  });

  it("handles HTTP 429", async () => {
    const result = await deliver(makeDelivery("/429"));

    expect(result).toMatchObject({
      kind: "HTTP_RESPONSE",
      status: 429,
    });
  });

  it("times out when the receiver takes too long", async () => {
    const result = await deliver(makeDelivery("/timeout"));

    expect(result.kind).toBe("NETWORK_ERROR");
  }, 15_000);

  it("handles a receiver that drops the connection", async () => {
    const result = await deliver(makeDelivery("/drop"));

    expect(result.kind).toBe("NETWORK_ERROR");
  });
  it("sends a correctly signed webhook to the receiver", async () => {
    const result = await deliver(makeDelivery("/webhook"));

    expect(result).toEqual({
      kind: "HTTP_RESPONSE",
      status: 200,
      retryAfter: null,
    });
  });
});
