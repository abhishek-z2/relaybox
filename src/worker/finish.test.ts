import { afterAll, afterEach, describe, expect, it } from "vitest";
import { prisma } from "../lib/prisma.js";
import { finishSuccess } from "./finish.js";

describe("finishSuccess", () => {
  let ownerId: string | undefined;

  afterEach(async () => {
    if (ownerId) {
      await prisma.owner.delete({
        where: { id: ownerId },
      });
      ownerId = undefined;
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("marks the delivery and its attempt as successful", async () => {
    const owner = await prisma.owner.create({
      data: { name: "Finish test owner" },
    });
    ownerId = owner.id;

    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "http://localhost:4001/200",
        signingSecret: "test-secret",
      },
    });

    const event = await prisma.event.create({
      data: {
        ownerId,
        eventType: "test.event",
        payload: { message: "Hello Relaybox" },
      },
    });

    const delivery = await prisma.delivery.create({
      data: {
        eventId: event.id,
        endpointId: endpoint.id,
        status: "IN_FLIGHT",
        claimCount: 1,
        lockedUntil: new Date(Date.now() + 60_000),
      },
    });

    await prisma.deliveryAttempt.create({
      data: {
        deliveryId: delivery.id,
        claimCount: 1,
      },
    });

    const result = await finishSuccess({
      deliveryId: delivery.id,
      claimCount: 1,
      httpStatus: 200,
      durationMs: 125,
    });

    expect(result).toBe(true);

    const updatedDelivery = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updatedDelivery.status).toBe("SUCCEEDED");
    expect(updatedDelivery.lockedUntil).toBeNull();

    const attempt = await prisma.deliveryAttempt.findUniqueOrThrow({
      where: {
        deliveryId_claimCount: {
          deliveryId: delivery.id,
          claimCount: 1,
        },
      },
    });

    expect(attempt.outcome).toBe("SUCCESS");
    expect(attempt.httpStatus).toBe(200);
    expect(attempt.durationMs).toBe(125);
  });
  it("rejects a worker with an outdated claimCount", async () => {
    const owner = await prisma.owner.create({
      data: { name: "Stale worker test" },
    });
    ownerId = owner.id;

    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "http://localhost:4001/200",
        signingSecret: "test-secret",
      },
    });

    const event = await prisma.event.create({
      data: {
        ownerId,
        eventType: "test.event",
        payload: {},
      },
    });

    const delivery = await prisma.delivery.create({
      data: {
        eventId: event.id,
        endpointId: endpoint.id,
        status: "IN_FLIGHT",
        claimCount: 2,
        lockedUntil: new Date(Date.now() + 60_000),
      },
    });

    // Represents the older worker's unfinished attempt.
    await prisma.deliveryAttempt.create({
      data: {
        deliveryId: delivery.id,
        claimCount: 1,
      },
    });

    const result = await finishSuccess({
      deliveryId: delivery.id,
      claimCount: 1,
      httpStatus: 200,
      durationMs: 100,
    });

    expect(result).toBe(false);

    const unchangedDelivery = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(unchangedDelivery.status).toBe("IN_FLIGHT");
    expect(unchangedDelivery.claimCount).toBe(2);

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
  it("rejects a worker whose lease has expired", async () => {
    const owner = await prisma.owner.create({
      data: { name: "Expired lease test" },
    });
    ownerId = owner.id;

    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "http://localhost:4001/200",
        signingSecret: "test-secret",
      },
    });

    const event = await prisma.event.create({
      data: {
        ownerId,
        eventType: "test.event",
        payload: {},
      },
    });

    const delivery = await prisma.delivery.create({
      data: {
        eventId: event.id,
        endpointId: endpoint.id,
        status: "IN_FLIGHT",
        claimCount: 1,
        lockedUntil: new Date(Date.now() - 60_000),
      },
    });

    await prisma.deliveryAttempt.create({
      data: {
        deliveryId: delivery.id,
        claimCount: 1,
      },
    });

    const result = await finishSuccess({
      deliveryId: delivery.id,
      claimCount: 1,
      httpStatus: 200,
      durationMs: 100,
    });

    expect(result).toBe(false);

    const unchangedDelivery = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(unchangedDelivery.status).toBe("IN_FLIGHT");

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
});
