import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../lib/prisma.js";
import { finishDelivery } from "./finish.js";
import type { DeliveryClassification } from "./classify.js";

let ownerId: string;
let endpointId: string;

async function createDelivery(retryCount = 0) {
  const event = await prisma.event.create({
    data: {
      ownerId,
      eventType: "test.event",
      payload: { message: "test" },
      deliveries: {
        create: {
          endpointId,
          retryCount,
          status: "IN_FLIGHT",
          claimCount: 1,
          lockedUntil: new Date(Date.now() + 60_000),
        },
      },
    },
    include: { deliveries: true },
  });

  return event.deliveries[0];
}

async function createAttempt(deliveryId: string) {
  return prisma.deliveryAttempt.create({
    data: {
      deliveryId,
      claimCount: 1,
    },
  });
}

async function finish(
  deliveryId: string,
  classification: DeliveryClassification,
) {
  return finishDelivery({
    deliveryId,
    claimCount: 1,
    classification,
    durationMs: 120,
  });
}

describe("finishDelivery", () => {
  beforeAll(async () => {
    const owner = await prisma.owner.create({
      data: {
        name: "finish-test-owner",
        endpoints: {
          create: {
            url: "http://localhost:4001/200",
            signingSecret: "test-secret",
          },
        },
      },
      include: { endpoints: true },
    });

    ownerId = owner.id;
    endpointId = owner.endpoints[0].id;
  });

  beforeEach(async () => {
    await prisma.deliveryAttempt.deleteMany({
      where: { delivery: { event: { ownerId } } },
    });
    await prisma.delivery.deleteMany({
      where: { event: { ownerId } },
    });
    await prisma.event.deleteMany({ where: { ownerId } });
  });

  afterAll(async () => {
    await prisma.owner.deleteMany({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it("marks successful deliveries and attempts as successful", async () => {
    const delivery = await createDelivery();
    await createAttempt(delivery.id);

    const result = await finish(delivery.id, {
      kind: "SUCCESS",
      httpStatus: 200,
    });

    expect(result).toBe(true);

    const updated = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });
    const attempt = await prisma.deliveryAttempt.findUniqueOrThrow({
      where: {
        deliveryId_claimCount: {
          deliveryId: delivery.id,
          claimCount: 1,
        },
      },
    });

    expect(updated.status).toBe("SUCCEEDED");
    expect(updated.lockedUntil).toBeNull();
    expect(updated.nextAttemptAt).toBeNull();
    expect(updated.retryCount).toBe(0);

    expect(attempt.outcome).toBe("SUCCESS");
    expect(attempt.httpStatus).toBe(200);
    expect(attempt.durationMs).toBe(120);
  });

  it("schedules a retryable failure and increments retryCount", async () => {
    const delivery = await createDelivery(0);
    await createAttempt(delivery.id);

    const result = await finish(delivery.id, {
      kind: "RETRYABLE_FAILURE",
      httpStatus: 500,
      error: "HTTP 500",
      retryAfter: null,
    });

    expect(result).toBe(true);

    const updated = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });
    const attempt = await prisma.deliveryAttempt.findUniqueOrThrow({
      where: {
        deliveryId_claimCount: {
          deliveryId: delivery.id,
          claimCount: 1,
        },
      },
    });

    expect(updated.status).toBe("PENDING");
    expect(updated.retryCount).toBe(1);
    expect(updated.nextAttemptAt).not.toBeNull();
    expect(updated.lockedUntil).toBeNull();

    expect(attempt.outcome).toBe("RETRYABLE_FAILURE");
    expect(attempt.httpStatus).toBe(500);
  });

  it("honours Retry-After when scheduling a 429 retry", async () => {
    const delivery = await createDelivery();
    await createAttempt(delivery.id);

    const before = Date.now();

    await finish(delivery.id, {
      kind: "RETRYABLE_FAILURE",
      httpStatus: 429,
      error: "HTTP 429",
      retryAfter: "10",
    });

    const updated = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updated.nextAttemptAt).not.toBeNull();
    expect(updated.nextAttemptAt!.getTime()).toBeGreaterThanOrEqual(
      before + 9_500,
    );
    expect(updated.retryCount).toBe(1);
  });

  it("marks permanent failures as DEAD without consuming a retry", async () => {
    const delivery = await createDelivery();
    await createAttempt(delivery.id);

    await finish(delivery.id, {
      kind: "PERMANENT_FAILURE",
      httpStatus: 400,
      error: "HTTP 400",
    });

    const updated = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });
    const attempt = await prisma.deliveryAttempt.findUniqueOrThrow({
      where: {
        deliveryId_claimCount: {
          deliveryId: delivery.id,
          claimCount: 1,
        },
      },
    });

    expect(updated.status).toBe("DEAD");
    expect(updated.retryCount).toBe(0);
    expect(updated.nextAttemptAt).toBeNull();
    expect(updated.lockedUntil).toBeNull();
    expect(attempt.outcome).toBe("PERMANENT_FAILURE");
  });

  it("marks a delivery DEAD when its retry budget is exhausted", async () => {
    const delivery = await createDelivery(8);
    await createAttempt(delivery.id);

    await finish(delivery.id, {
      kind: "RETRYABLE_FAILURE",
      httpStatus: 500,
      error: "HTTP 500",
      retryAfter: null,
    });

    const updated = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updated.status).toBe("DEAD");
    expect(updated.retryCount).toBe(8);
    expect(updated.nextAttemptAt).toBeNull();
    expect(updated.lockedUntil).toBeNull();
  });

  it("rejects a finish when the fencing token does not match", async () => {
    const delivery = await createDelivery();
    await createAttempt(delivery.id);

    const result = await finishDelivery({
      deliveryId: delivery.id,
      claimCount: 2,
      classification: { kind: "SUCCESS", httpStatus: 200 },
      durationMs: 120,
    });

    expect(result).toBe(false);

    const updated = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updated.status).toBe("IN_FLIGHT");

    const attempt = await prisma.deliveryAttempt.findUniqueOrThrow({
      where: {
        deliveryId_claimCount: {
          deliveryId: delivery.id,
          claimCount: 1,
        },
      },
    });

    expect(attempt.outcome).toBeNull();
  });
  it("prevents a stale worker from modifying a reclaimed delivery", async () => {
    const delivery = await createDelivery();
    await createAttempt(delivery.id);

    // Simulate Worker B reclaiming the delivery.
    await prisma.delivery.update({
      where: { id: delivery.id },
      data: { claimCount: 2 },
    });

    // Worker A returns late with its old fencing token.
    const result = await finishDelivery({
      deliveryId: delivery.id,
      claimCount: 1,
      classification: { kind: "SUCCESS", httpStatus: 200 },
      durationMs: 120,
    });

    expect(result).toBe(false);

    const updatedDelivery = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updatedDelivery.status).toBe("IN_FLIGHT");
    expect(updatedDelivery.claimCount).toBe(2);

    const attempt = await prisma.deliveryAttempt.findUniqueOrThrow({
      where: {
        deliveryId_claimCount: {
          deliveryId: delivery.id,
          claimCount: 1,
        },
      },
    });

    expect(attempt.outcome).toBe("STALE");
  });
});
