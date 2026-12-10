import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { randomBytes } from "node:crypto";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import { hashApiKey } from "../lib/api-keys.js";

let ownerId: string;
let rawApiKey: string;
let endpointId: string;
let otherOwnerId: string | undefined;

beforeEach(async () => {
  rawApiKey = randomBytes(32).toString("base64url");

  const owner = await prisma.owner.create({
    data: {
      name: "Delivery Replay Test Owner",
      apiKeys: {
        create: {
          keyHash: hashApiKey(rawApiKey),
        },
      },
      endpoints: {
        create: {
          url: "https://example.com/webhook",
          signingSecret: randomBytes(32).toString("base64url"),
        },
      },
    },
    include: {
      endpoints: true,
    },
  });

  ownerId = owner.id;
  endpointId = owner.endpoints[0].id;
});

afterEach(async () => {
  if (ownerId) {
    await prisma.owner.delete({
      where: { id: ownerId },
    });
  }
  if (otherOwnerId) {
    await prisma.owner.delete({
      where: { id: otherOwnerId },
    });
    otherOwnerId = undefined;
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/deliveries/:id/replay", () => {
  it("replays a DEAD delivery while preserving its claim count and attempt history", async () => {
    const event = await prisma.event.create({
      data: {
        ownerId,
        eventType: "test.event",
        payload: { message: "replay me" },
        deliveries: {
          create: {
            endpointId,
            status: "DEAD",
            retryCount: 8,
            claimCount: 8,
          },
        },
      },
      include: {
        deliveries: true,
      },
    });

    const delivery = event.deliveries[0];

    const previousAttempt = await prisma.deliveryAttempt.create({
      data: {
        deliveryId: delivery.id,
        claimCount: 8,
      },
    });

    const before = Date.now();

    const response = await request(app)
      .post(`/api/deliveries/${delivery.id}/replay`)
      .set("Authorization", `Bearer ${rawApiKey}`);
    console.log("Response body:", response.body);
    const after = Date.now();

    expect(response.status).toBe(200);

    const updated = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updated.status).toBe("PENDING");
    expect(updated.retryCount).toBe(0);
    expect(updated.claimCount).toBe(8);

    expect(updated.nextAttemptAt).not.toBeNull();
    expect(updated.nextAttemptAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(updated.nextAttemptAt!.getTime()).toBeLessThanOrEqual(after);

    expect(updated.lockedUntil).toBeNull();

    const attempts = await prisma.deliveryAttempt.findMany({
      where: { deliveryId: delivery.id },
    });

    expect(attempts).toHaveLength(1);
    expect(attempts[0].id).toBe(previousAttempt.id);
    expect(attempts[0].claimCount).toBe(8);
  });

  it("rejects replaying a SUCCEEDED delivery", async () => {
    const event = await prisma.event.create({
      data: {
        ownerId,
        eventType: "test.event",
        payload: { message: "already delivered" },
        deliveries: {
          create: {
            endpointId,
            status: "SUCCEEDED",
            retryCount: 3,
            claimCount: 4,
          },
        },
      },
      include: {
        deliveries: true,
      },
    });

    const delivery = event.deliveries[0];

    const response = await request(app)
      .post(`/api/deliveries/${delivery.id}/replay`)
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(409);

    const unchanged = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(unchanged.status).toBe("SUCCEEDED");
    expect(unchanged.retryCount).toBe(3);
    expect(unchanged.claimCount).toBe(4);
  });

  it("does not allow an owner to replay another owner's delivery", async () => {
    const otherOwner = await prisma.owner.create({
      data: {
        name: "Another Test Owner",
        apiKeys: {
          create: {
            keyHash: hashApiKey(randomBytes(32).toString("base64url")),
          },
        },
        endpoints: {
          create: {
            url: "https://example.com/another-webhook",
            signingSecret: randomBytes(32).toString("base64url"),
          },
        },
      },
      include: {
        endpoints: true,
      },
    });

    otherOwnerId = otherOwner.id;

    const event = await prisma.event.create({
      data: {
        ownerId: otherOwner.id,
        eventType: "test.event",
        payload: { message: "not yours" },
        deliveries: {
          create: {
            endpointId: otherOwner.endpoints[0].id,
            status: "DEAD",
            retryCount: 8,
            claimCount: 8,
          },
        },
      },
      include: {
        deliveries: true,
      },
    });

    const delivery = event.deliveries[0];

    const response = await request(app)
      .post(`/api/deliveries/${delivery.id}/replay`)
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(404);

    const unchanged = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(unchanged.status).toBe("DEAD");
    expect(unchanged.retryCount).toBe(8);
    expect(unchanged.claimCount).toBe(8);
  });

  it("allows only one successful replay when requests happen concurrently", async () => {
    const event = await prisma.event.create({
      data: {
        ownerId,
        eventType: "test.event",
        payload: { message: "concurrent replay" },
        deliveries: {
          create: {
            endpointId,
            status: "DEAD",
            retryCount: 8,
            claimCount: 8,
          },
        },
      },
      include: {
        deliveries: true,
      },
    });

    const delivery = event.deliveries[0];

    const makeRequest = () =>
      request(app)
        .post(`/api/deliveries/${delivery.id}/replay`)
        .set("Authorization", `Bearer ${rawApiKey}`);

    const responses = await Promise.all([makeRequest(), makeRequest()]);

    const statuses = responses.map((response) => response.status);

    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(1);

    const updated = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updated.status).toBe("PENDING");
    expect(updated.retryCount).toBe(0);
    expect(updated.claimCount).toBe(8);
  });
});
