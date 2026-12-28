import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { randomBytes } from "node:crypto";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";

let ownerId: string;
let endpointId: string;
let userId: string;
let sessionAgent: ReturnType<typeof request.agent>;

beforeEach(async () => {
  const owner = await prisma.owner.create({
    data: {
      name: "Delivery Replay Test Owner",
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

  sessionAgent = request.agent(app);

  const signupResponse = await sessionAgent
    .post("/api/auth/sign-up/email")
    .set("Origin", "http://localhost:5173")
    .send({
      name: "Delivery Replay Test User",
      email: `delivery-replay-test-${randomBytes(8).toString("hex")}@example.com`,
      password: "Test-password-123!",
    });

  expect(signupResponse.status).toBe(200);

  userId = signupResponse.body.user.id;

  await prisma.membership.create({
    data: {
      userId,
      ownerId,
      role: "OWNER",
    },
  });
});

afterEach(async () => {
  if (ownerId) {
    await prisma.owner.delete({
      where: { id: ownerId },
    });
  }

  if (userId) {
    await prisma.user.delete({
      where: { id: userId },
    });
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

function authenticatedRequest(deliveryId: string) {
  return sessionAgent
    .post(`/api/deliveries/${deliveryId}/replay`)
    .set("X-Workspace-Id", ownerId);
}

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

    const response = await authenticatedRequest(delivery.id);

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

    const response = await authenticatedRequest(delivery.id);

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

    const response = await authenticatedRequest(delivery.id);

    expect(response.status).toBe(404);

    const unchanged = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(unchanged.status).toBe("DEAD");
    expect(unchanged.retryCount).toBe(8);
    expect(unchanged.claimCount).toBe(8);

    await prisma.owner.delete({
      where: { id: otherOwner.id },
    });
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

    const makeRequest = () => authenticatedRequest(delivery.id);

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
