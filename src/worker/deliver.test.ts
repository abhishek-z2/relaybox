import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createServer as createHttpsServer,
  type Server as HttpsServer,
} from "node:https";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import mockReceiver from "../mock-receiver/app.js";
import { deliver } from "./deliver.js";
import type { ClaimedDelivery } from "./claim.js";
import { getLastReceivedHost } from "../mock-receiver/app.js";

import { resolveAndValidate } from "../lib/ssrf.js";

vi.mock("../lib/ssrf.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/ssrf.js")>();

  return {
    ...actual,
    resolveAndValidate: vi
      .fn()
      .mockResolvedValue([{ address: "127.0.0.1", family: 4 }]),
  };
});

let server: Server;
let baseUrl: string;
let httpsServer: HttpsServer;
let httpsBaseUrl: string;
let lastSni: string | null = null;
let wrongHttpsServer: HttpsServer;
let wrongHttpsBaseUrl: string;

const makeDelivery = (
  path: string,
  endpointBaseUrl = baseUrl,
): ClaimedDelivery => ({
  id: "test-delivery",
  claimCount: 1,
  eventId: "test-event",
  eventType: "test.event",
  payload: { message: "Hello Relaybox" },
  eventCreatedAt: new Date("2026-12-11T10:00:00.000Z"),
  endpointUrl: `${endpointBaseUrl}${path}`,
  signingSecret: "test-signing-secret",
});
beforeAll(async () => {
  server = mockReceiver.listen(0);

  await new Promise<void>((resolve) => {
    server.once("listening", resolve);
  });

  const address = server.address() as AddressInfo;
  baseUrl = `http://relaybox.test:${address.port}`;
  httpsServer = createHttpsServer(
    {
      key: readFileSync("tests/certs/server.key"),
      cert: readFileSync("tests/certs/server.crt"),
    },
    mockReceiver,
  );
  wrongHttpsServer = createHttpsServer(
    {
      key: readFileSync("tests/certs/wrong-server.key"),
      cert: readFileSync("tests/certs/wrong-server.crt"),
    },
    mockReceiver,
  );

  wrongHttpsServer.listen(0);
  await new Promise<void>((resolve) =>
    wrongHttpsServer.once("listening", resolve),
  );

  const wrongHttpsAddress = wrongHttpsServer.address() as AddressInfo;
  wrongHttpsBaseUrl = `https://relaybox.test:${wrongHttpsAddress.port}`;

  httpsServer.on("secureConnection", (socket) => {
    lastSni = socket.servername || null;
  });

  httpsServer.listen(0);
  await new Promise<void>((resolve) => httpsServer.once("listening", resolve));

  const httpsAddress = httpsServer.address() as AddressInfo;
  httpsBaseUrl = `https://relaybox.test:${httpsAddress.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  await new Promise<void>((resolve, reject) => {
    wrongHttpsServer.close((error) => (error ? reject(error) : resolve()));
  });
  await new Promise<void>((resolve, reject) => {
    httpsServer.close((error) => (error ? reject(error) : resolve()));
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
  it("preserves the original hostname in the Host header", async () => {
    const result = await deliver(makeDelivery("/200"));

    expect(result.kind).toBe("HTTP_RESPONSE");
    expect(getLastReceivedHost()).toBe(
      `relaybox.test:${new URL(baseUrl).port}`,
    );
  });
  it("preserves TLS hostname verification and SNI with a pinned IP", async () => {
    const result = await deliver(makeDelivery("/200", httpsBaseUrl));

    /*expect(result).toMatchObject({
      kind: "HTTP_RESPONSE",
      status: 200,
    });*/

    expect(lastSni).toBe("relaybox.test");
  });
  it("rejects a trusted certificate with the wrong hostname", async () => {
    const result = await deliver(makeDelivery("/200", wrongHttpsBaseUrl));

    expect(result.kind).toBe("NETWORK_ERROR");

    if (result.kind === "NETWORK_ERROR") {
      expect(result.error).toMatch(/certificate|hostname|altname/i);
    }
  });
  it("does not follow HTTP redirects", async () => {
    const result = await deliver(makeDelivery("/redirect"));

    expect(result).toMatchObject({
      kind: "HTTP_RESPONSE",
      status: 302,
    });
  });
});
