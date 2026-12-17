import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import request from "supertest";
import { randomBytes } from "node:crypto";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import { hashApiKey } from "../lib/api-keys.js";

let ownerId: string;
let rawApiKey: string;

beforeEach(async () => {
  rawApiKey = randomBytes(32).toString("base64url");

  const owner = await prisma.owner.create({
    data: {
      name: "Event Test Owner",
      apiKeys: {
        create: {
          keyHash: hashApiKey(rawApiKey),
        },
      },
    },
  });

  ownerId = owner.id;
});

afterEach(async () => {
  if (ownerId) {
    await prisma.owner.delete({
      where: { id: ownerId },
    });
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

function authenticatedRequest() {
  return request(app)
    .post("/api/events")
    .set("Authorization", `Bearer ${rawApiKey}`);
}

describe("POST /api/events", () => {
  it("creates an event and a delivery for each enabled endpoint", async () => {
    const enabledEndpoint1 = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/first",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const enabledEndpoint2 = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/second",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const disabledEndpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/disabled",
        signingSecret: randomBytes(32).toString("base64url"),
        enabled: false,
      },
    });

    const response = await authenticatedRequest().send({
      eventType: "order.created",
      payload: { orderId: "ord_123" },
    });

    expect(response.status).toBe(202);

    const events = await prisma.event.findMany({
      where: { ownerId },
      include: { deliveries: true },
    });

    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe("order.created");
    expect(events[0].payload).toEqual({ orderId: "ord_123" });

    const deliveries = events[0].deliveries;

    expect(deliveries).toHaveLength(2);

    const deliveredEndpointIds = deliveries.map(
      (delivery) => delivery.endpointId,
    );

    expect(deliveredEndpointIds).toContain(enabledEndpoint1.id);
    expect(deliveredEndpointIds).toContain(enabledEndpoint2.id);
    expect(deliveredEndpointIds).not.toContain(disabledEndpoint.id);
  });

  it("rolls back the event when delivery creation fails during ingestion", async () => {
    await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/webhook",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const originalTransaction = prisma.$transaction.bind(prisma);

    const transactionSpy = vi.spyOn(prisma, "$transaction");

    transactionSpy.mockImplementation(async (callback: any) => {
      return originalTransaction(async (tx) => {
        // Wrap the real transaction client.
        const failingTx = new Proxy(tx, {
          get(target, property, receiver) {
            if (property === "delivery") {
              return new Proxy(target.delivery, {
                get(deliveryTarget, deliveryProperty, deliveryReceiver) {
                  if (deliveryProperty === "createMany") {
                    return async () => {
                      throw new Error("Simulated delivery creation failure");
                    };
                  }

                  return Reflect.get(
                    deliveryTarget,
                    deliveryProperty,
                    deliveryReceiver,
                  );
                },
              });
            }

            return Reflect.get(target, property, receiver);
          },
        });

        return callback(failingTx);
      });
    });

    try {
      const response = await authenticatedRequest().send({
        eventType: "order.created",
        payload: { orderId: "ord_rollback" },
      });

      expect(response.status).toBe(500);

      // Verify the real database state, not the mock.
      expect(await prisma.event.count({ where: { ownerId } })).toBe(0);

      expect(
        await prisma.delivery.count({
          where: { event: { ownerId } },
        }),
      ).toBe(0);
    } finally {
      transactionSpy.mockRestore();
    }
  });
  it("returns the original event for a duplicate idempotency key", async () => {
    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/webhook",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const payload = {
      eventType: "order.created",
      payload: { orderId: "ord_123" },
    };

    const firstResponse = await authenticatedRequest()
      .set("Idempotency-Key", "checkout-123")
      .send(payload);

    const secondResponse = await authenticatedRequest()
      .set("Idempotency-Key", "checkout-123")
      .send(payload);

    expect(firstResponse.status).toBe(202);
    expect(secondResponse.status).toBe(200);

    expect(secondResponse.body.eventId).toBe(firstResponse.body.eventId);

    expect(await prisma.event.count({ where: { ownerId } })).toBe(1);

    expect(
      await prisma.delivery.count({
        where: { endpointId: endpoint.id },
      }),
    ).toBe(1);
  });
  it("handles concurrent submissions with the same idempotency key", async () => {
    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/webhook",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const payload = {
      eventType: "order.created",
      payload: { orderId: "ord_concurrent" },
    };

    const responses = await Promise.all([
      authenticatedRequest()
        .set("Idempotency-Key", "concurrent-checkout-123")
        .send(payload),

      authenticatedRequest()
        .set("Idempotency-Key", "concurrent-checkout-123")
        .send(payload),
    ]);

    expect(responses.map((response) => response.status)).toContain(202);

    expect(responses[0].body.eventId).toBe(responses[1].body.eventId);

    expect(await prisma.event.count({ where: { ownerId } })).toBe(1);

    expect(
      await prisma.delivery.count({
        where: { endpointId: endpoint.id },
      }),
    ).toBe(1);
  });

  it("returns events with pagination", async () => {
    // Create 5 events for this owner
    for (let i = 1; i <= 5; i++) {
      await prisma.event.create({
        data: {
          ownerId,
          eventType: `test.event.${i}`,
          payload: { index: i },
        },
      });
    }

    // Request page 1
    const firstResponse = await request(app)
      .get("/api/events?page=1&limit=2")
      .set("Authorization", `Bearer ${rawApiKey}`);

    // Request page 2
    const secondResponse = await request(app)
      .get("/api/events?page=2&limit=2")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(firstResponse.status).toBe(200);
    expect(secondResponse.status).toBe(200);

    expect(firstResponse.body.events).toHaveLength(2);
    expect(secondResponse.body.events).toHaveLength(2);

    // Verify pagination metadata
    expect(firstResponse.body.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 5,
      totalPages: 3,
    });

    expect(secondResponse.body.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 5,
      totalPages: 3,
    });

    // Verify pages don't contain overlapping events
    const firstPageIds = firstResponse.body.events.map(
      (event: { id: string }) => event.id,
    );

    const secondPageIds = secondResponse.body.events.map(
      (event: { id: string }) => event.id,
    );

    expect(firstPageIds).not.toEqual(expect.arrayContaining(secondPageIds));
  });

  it("uses default pagination values when parameters are omitted", async () => {
    for (let i = 1; i <= 3; i++) {
      await prisma.event.create({
        data: {
          ownerId,
          eventType: `test.event.${i}`,
          payload: {},
        },
      });
    }

    const response = await request(app)
      .get("/api/events")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(200);
    expect(response.body.events).toHaveLength(3);

    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 3,
      totalPages: 1,
    });
  });
  it.each([
    ["page=abc", "non-numeric page"],
    ["page=0", "zero page"],
    ["page=-1", "negative page"],
    ["page=1.5", "decimal page"],
    ["limit=101", "limit above maximum"],
    ["limit=0", "zero limit"],
  ])("rejects invalid pagination: %s (%s)", async (query) => {
    const response = await request(app)
      .get(`/api/events?${query}`)
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(400);
  });
  it("only returns events belonging to the authenticated owner", async () => {
    // Create another owner with their own API key
    const otherRawApiKey = randomBytes(32).toString("base64url");

    const otherOwner = await prisma.owner.create({
      data: {
        name: "Another Owner",
        apiKeys: {
          create: {
            keyHash: hashApiKey(otherRawApiKey),
          },
        },
      },
    });

    try {
      // Create one event for each owner
      await prisma.event.create({
        data: {
          ownerId,
          eventType: "my.event",
          payload: { owner: "first" },
        },
      });

      await prisma.event.create({
        data: {
          ownerId: otherOwner.id,
          eventType: "other.event",
          payload: { owner: "second" },
        },
      });

      // Request events using the first owner's API key
      const response = await request(app)
        .get("/api/events")
        .set("Authorization", `Bearer ${rawApiKey}`);

      expect(response.status).toBe(200);
      expect(response.body.events).toHaveLength(1);
      expect(response.body.events[0].eventType).toBe("my.event");
    } finally {
      await prisma.owner.delete({
        where: { id: otherOwner.id },
      });
    }
  });
  it("returns an event with its deliveries", async () => {
    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/webhook",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const event = await prisma.event.create({
      data: {
        ownerId,
        eventType: "order.created",
        payload: { orderId: "ord_123" },
        deliveries: {
          create: {
            endpointId: endpoint.id,
          },
        },
      },
    });

    const response = await request(app)
      .get(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(200);
    expect(response.body.event.id).toBe(event.id);
    expect(response.body.event.deliveries).toHaveLength(1);

    expect(response.body.event.deliveries[0]).not.toHaveProperty("claimCount");
    expect(response.body.event.deliveries[0]).not.toHaveProperty("lockedUntil");
  });
  it("returns 404 for a nonexistent event", async () => {
    const response = await request(app)
      .get("/api/events/nonexistent-event")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(404);
  });
  it("does not allow access to another owner's event", async () => {
    const otherOwner = await prisma.owner.create({
      data: {
        name: "Another Owner",
        apiKeys: {
          create: {
            keyHash: hashApiKey(randomBytes(32).toString("base64url")),
          },
        },
      },
    });

    try {
      const otherEvent = await prisma.event.create({
        data: {
          ownerId: otherOwner.id,
          eventType: "private.event",
          payload: {},
        },
      });

      const response = await request(app)
        .get(`/api/events/${otherEvent.id}`)
        .set("Authorization", `Bearer ${rawApiKey}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe("Event not found");
    } finally {
      await prisma.owner.delete({
        where: { id: otherOwner.id },
      });
    }
  });
  it("filters events by exact event type", async () => {
    await prisma.event.createMany({
      data: [
        { ownerId, eventType: "order.created", payload: {} },
        { ownerId, eventType: "order.created", payload: {} },
        { ownerId, eventType: "order.updated", payload: {} },
      ],
    });

    const response = await request(app)
      .get("/api/events?eventType=order.created")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(200);
    expect(response.body.events).toHaveLength(2);

    expect(
      response.body.events.every(
        (event: { eventType: string }) => event.eventType === "order.created",
      ),
    ).toBe(true);

    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
    });
  });
  it("calculates pagination metadata using filtered events", async () => {
    await prisma.event.createMany({
      data: [
        { ownerId, eventType: "order.created", payload: { index: 1 } },
        { ownerId, eventType: "order.created", payload: { index: 2 } },
        { ownerId, eventType: "order.created", payload: { index: 3 } },
        { ownerId, eventType: "order.updated", payload: { index: 4 } },
        { ownerId, eventType: "order.updated", payload: { index: 5 } },
      ],
    });

    const response = await request(app)
      .get("/api/events?eventType=order.created&page=1&limit=2")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(200);
    expect(response.body.events).toHaveLength(2);

    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    expect(
      response.body.events.every(
        (event: { eventType: string }) => event.eventType === "order.created",
      ),
    ).toBe(true);
  });
  it("rejects an empty event type filter", async () => {
    const response = await request(app)
      .get("/api/events?eventType=")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(400);
  });
  it("only returns the authenticated owner's events when filtering", async () => {
    const otherOwner = await prisma.owner.create({
      data: {
        name: "Another Owner",
        apiKeys: {
          create: {
            keyHash: hashApiKey(randomBytes(32).toString("base64url")),
          },
        },
      },
    });

    try {
      await prisma.event.createMany({
        data: [
          { ownerId, eventType: "order.created", payload: {} },
          { ownerId: otherOwner.id, eventType: "order.created", payload: {} },
        ],
      });

      const response = await request(app)
        .get("/api/events?eventType=order.created")
        .set("Authorization", `Bearer ${rawApiKey}`);

      expect(response.status).toBe(200);
      expect(response.body.events).toHaveLength(1);
      expect(response.body.events[0].eventType).toBe("order.created");
      expect(response.body.pagination.total).toBe(1);
    } finally {
      await prisma.owner.delete({
        where: { id: otherOwner.id },
      });
    }
  });
});
