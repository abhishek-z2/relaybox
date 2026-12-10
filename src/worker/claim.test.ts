import { afterAll, afterEach, describe, expect, it } from "vitest";
import { prisma } from "../lib/prisma.js";
import { claimDeliveries } from "./claim.js";

describe("claimDeliveries", () => {
  let ownerId: string | undefined;
  let deliveryId: string | undefined;

  afterEach(async () => {
    if (ownerId) {
      await prisma.owner.delete({
        where: { id: ownerId },
      });
      ownerId = undefined;
      deliveryId = undefined;
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("claims a pending delivery and creates its attempt", async () => {
    const owner = await prisma.owner.create({
      data: { name: "Claim test owner" },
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
      },
    });
    deliveryId = delivery.id;

    const claimed = await claimDeliveries();

    expect(claimed.some((item) => item.id === deliveryId)).toBe(true);

    const updatedDelivery = await prisma.delivery.findUniqueOrThrow({
      where: { id: deliveryId },
    });

    expect(updatedDelivery.status).toBe("IN_FLIGHT");
    expect(updatedDelivery.claimCount).toBe(1);
    expect(updatedDelivery.lockedUntil).not.toBeNull();

    const attempts = await prisma.deliveryAttempt.findMany({
      where: { deliveryId },
    });

    expect(attempts).toHaveLength(1);
    expect(attempts[0].claimCount).toBe(1);
    expect(attempts[0].outcome).toBeNull();
  });

  it("claims only eligible deliveries up to the batch limit", async () => {
    const owner = await prisma.owner.create({
      data: { name: "Batch test owner" },
    });
    ownerId = owner.id;

    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "http://localhost:4001/200",
        signingSecret: "test-secret",
      },
    });

    const deliveryIds: string[] = [];
    const eligibleIds: string[] = [];
    let futureDeliveryId = "";

    // Create 7 deliveries: 6 eligible, 1 scheduled for the future.
    for (let i = 0; i < 7; i++) {
      const event = await prisma.event.create({
        data: {
          ownerId,
          eventType: "test.event",
          payload: { index: i },
        },
      });

      const delivery = await prisma.delivery.create({
        data: {
          eventId: event.id,
          endpointId: endpoint.id,
          ...(i === 6 ? { nextAttemptAt: new Date(Date.now() + 60_000) } : {}),
        },
      });

      deliveryIds.push(delivery.id);

      if (i === 6) {
        futureDeliveryId = delivery.id;
      } else {
        eligibleIds.push(delivery.id);
      }
    }

    const claimed = await claimDeliveries();

    expect(claimed).toHaveLength(5);

    const claimedIds = claimed.map((item) => item.id);

    // Every claimed delivery must have been eligible.
    expect(claimedIds.every((id) => eligibleIds.includes(id))).toBe(true);

    // The future delivery must not have been claimed.
    expect(claimedIds).not.toContain(futureDeliveryId);

    const deliveries = await prisma.delivery.findMany({
      where: { id: { in: deliveryIds } },
    });

    expect(deliveries.filter((d) => d.status === "IN_FLIGHT")).toHaveLength(5);

    expect(deliveries.filter((d) => d.status === "PENDING")).toHaveLength(2);
  });

  it("prevents two concurrent workers from claiming the same delivery", async () => {
    const owner = await prisma.owner.create({
      data: { name: "Concurrency test owner" },
    });
    ownerId = owner.id;

    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "http://localhost:4001/200",
        signingSecret: "test-secret",
      },
    });

    for (let i = 0; i < 10; i++) {
      const event = await prisma.event.create({
        data: {
          ownerId,
          eventType: "test.event",
          payload: { index: i },
        },
      });

      await prisma.delivery.create({
        data: {
          eventId: event.id,
          endpointId: endpoint.id,
        },
      });
    }

    // Simulate two independent workers claiming simultaneously.
    const [workerA, workerB] = await Promise.all([
      claimDeliveries(),
      claimDeliveries(),
    ]);

    const workerAIds = workerA.map((d) => d.id);
    const workerBIds = workerB.map((d) => d.id);

    // Neither worker should receive a delivery claimed by the other.
    const overlap = workerAIds.filter((id) => workerBIds.includes(id));

    expect(overlap).toHaveLength(0);

    // Both workers should have claimed their full batches.
    expect(workerA).toHaveLength(5);
    expect(workerB).toHaveLength(5);

    // All ten deliveries should have been claimed exactly once.
    expect(new Set([...workerAIds, ...workerBIds]).size).toBe(10);
  });

  it("reclaims an expired delivery and abandons its previous attempt", async () => {
    const owner = await prisma.owner.create({
      data: { name: "Expired lease test owner" },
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
        payload: { message: "Expired lease" },
      },
    });

    const delivery = await prisma.delivery.create({
      data: {
        eventId: event.id,
        endpointId: endpoint.id,
        status: "IN_FLIGHT",
        claimCount: 1,
        retryCount: 0,
        lockedUntil: new Date(Date.now() - 60_000),
      },
    });
    deliveryId = delivery.id;

    // Worker A's original attempt.
    await prisma.deliveryAttempt.create({
      data: {
        deliveryId: delivery.id,
        claimCount: 1,
      },
    });

    // Worker B should recover and reclaim it.
    const claimed = await claimDeliveries();

    const recovered = claimed.find((item) => item.id === delivery.id);
    expect(recovered).toBeDefined();
    expect(recovered!.claimCount).toBe(2);

    const updatedDelivery = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updatedDelivery.status).toBe("IN_FLIGHT");
    expect(updatedDelivery.claimCount).toBe(2);
    expect(updatedDelivery.retryCount).toBe(1);
    expect(updatedDelivery.lockedUntil).not.toBeNull();

    const attempts = await prisma.deliveryAttempt.findMany({
      where: { deliveryId: delivery.id },
      orderBy: { claimCount: "asc" },
    });

    expect(attempts).toHaveLength(2);
    expect(attempts[0].outcome).toBe("ABANDONED");
    expect(attempts[1].claimCount).toBe(2);
    expect(attempts[1].outcome).toBeNull();
  });
  it("marks an expired delivery as DEAD when its retry budget is exhausted", async () => {
    // Create an owner, endpoint, and event as in the previous test.

    const owner = await prisma.owner.create({
      data: { name: "Expired lease test owner" },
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
        payload: { message: "Expired lease" },
      },
    });

    const delivery = await prisma.delivery.create({
      data: {
        eventId: event.id,
        endpointId: endpoint.id,
        status: "IN_FLIGHT",
        claimCount: 9,
        retryCount: 8,
        lockedUntil: new Date(Date.now() - 60_000),
      },
    });
    deliveryId = delivery.id;

    await prisma.deliveryAttempt.create({
      data: {
        deliveryId: delivery.id,
        claimCount: 9,
      },
    });

    const claimed = await claimDeliveries();

    expect(claimed.find((item) => item.id === delivery.id)).toBeUndefined();

    const updatedDelivery = await prisma.delivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });

    expect(updatedDelivery.status).toBe("DEAD");
    expect(updatedDelivery.claimCount).toBe(9);
    expect(updatedDelivery.retryCount).toBe(8);
    expect(updatedDelivery.lockedUntil).toBeNull();

    const attempt = await prisma.deliveryAttempt.findUniqueOrThrow({
      where: {
        deliveryId_claimCount: {
          deliveryId: delivery.id,
          claimCount: 9,
        },
      },
    });

    expect(attempt.outcome).toBe("ABANDONED");
  });
});
