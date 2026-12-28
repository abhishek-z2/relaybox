import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireSession } from "../middleware/require-session.js";
import { requireWorkspace } from "../middleware/require-workspace.js";

const router = Router();

const overviewQuerySchema = z.object({
  window: z.enum(["1h", "24h", "7d", "30d"]).default("24h"),
});

const windowDurationMs = {
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

router.get("/overview", requireSession, requireWorkspace, async (req, res) => {
  const result = overviewQuerySchema.safeParse(req.query);

  if (!result.success) {
    res.status(400).json({
      error: "Invalid time window",
      details: result.error.issues,
    });
    return;
  }

  const window = result.data.window;
  const now = new Date();
  const since = new Date(now.getTime() - windowDurationMs[window]);

  // Workspace ownership comes from the validated membership.
  const ownerId = req.workspace!.id;

  const eventWhere = {
    ownerId,
    createdAt: {
      gte: since,
    },
  };

  const [ingested, eventTypes] = await Promise.all([
    prisma.event.count({
      where: eventWhere,
    }),

    prisma.event.groupBy({
      by: ["eventType"],
      where: eventWhere,
    }),
  ]);

  const deliveryGroups = await prisma.delivery.groupBy({
    by: ["status"],
    where: {
      createdAt: {
        gte: since,
      },
      event: {
        is: {
          ownerId,
        },
      },
      endpoint: {
        is: {
          ownerId,
        },
      },
    },
    _count: {
      _all: true,
    },
  });

  const deliveryCounts = {
    PENDING: 0,
    IN_FLIGHT: 0,
    SUCCEEDED: 0,
    DEAD: 0,
  };

  for (const group of deliveryGroups) {
    deliveryCounts[group.status] = group._count._all;
  }

  const terminal = deliveryCounts.SUCCEEDED + deliveryCounts.DEAD;

  const successRate =
    terminal === 0 ? null : (deliveryCounts.SUCCEEDED / terminal) * 100;

  const liveQueueGroups = await prisma.delivery.groupBy({
    by: ["status"],
    where: {
      status: {
        in: ["PENDING", "IN_FLIGHT", "DEAD"],
      },
      event: {
        is: {
          ownerId,
        },
      },
      endpoint: {
        is: {
          ownerId,
        },
      },
    },
    _count: {
      _all: true,
    },
  });

  const queue = {
    pending: 0,
    inFlight: 0,
    dead: 0,
  };

  for (const group of liveQueueGroups) {
    if (group.status === "PENDING") {
      queue.pending = group._count._all;
    }

    if (group.status === "IN_FLIGHT") {
      queue.inFlight = group._count._all;
    }

    if (group.status === "DEAD") {
      queue.dead = group._count._all;
    }
  }

  const attentionRequired = await prisma.delivery.findMany({
    where: {
      status: "DEAD",
      event: {
        is: {
          ownerId,
        },
      },
      endpoint: {
        is: {
          ownerId,
        },
      },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 5,
    select: {
      id: true,
      createdAt: true,

      event: {
        select: {
          id: true,
          eventType: true,
        },
      },

      endpoint: {
        select: {
          id: true,
          url: true,
        },
      },

      _count: {
        select: {
          deliveryAttempts: true,
        },
      },

      deliveryAttempts: {
        orderBy: {
          createdAt: "desc",
        },
        take: 1,
        select: {
          httpStatus: true,
          error: true,
          outcome: true,
        },
      },
    },
  });

  const attentionRequiredData = attentionRequired.map((delivery) => {
    const latestAttempt = delivery.deliveryAttempts[0];

    return {
      deliveryId: delivery.id,
      eventId: delivery.event.id,
      eventType: delivery.event.eventType,
      endpointId: delivery.endpoint.id,
      endpointUrl: delivery.endpoint.url,
      failure: {
        httpStatus: latestAttempt?.httpStatus ?? null,
        error: latestAttempt?.error ?? null,
      },
      attemptCount: delivery._count.deliveryAttempts,
      createdAt: delivery.createdAt,
    };
  });

  const recentEvents = await prisma.event.findMany({
    where: {
      ownerId,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 5,
    select: {
      id: true,
      eventType: true,
      createdAt: true,
      deliveries: {
        select: {
          status: true,
        },
      },
    },
  });

  const recentEventsData = recentEvents.map((event) => {
    const deliverySummary = {
      total: event.deliveries.length,
      pending: 0,
      inFlight: 0,
      succeeded: 0,
      dead: 0,
    };

    for (const delivery of event.deliveries) {
      switch (delivery.status) {
        case "PENDING":
          deliverySummary.pending++;
          break;

        case "IN_FLIGHT":
          deliverySummary.inFlight++;
          break;

        case "SUCCEEDED":
          deliverySummary.succeeded++;
          break;

        case "DEAD":
          deliverySummary.dead++;
          break;
      }
    }

    return {
      id: event.id,
      eventType: event.eventType,
      createdAt: event.createdAt,
      deliverySummary,
    };
  });

  res.json({
    window,
    metrics: {
      events: {
        ingested,
        eventTypes: eventTypes.length,
      },
      deliveries: {
        successRate,
        succeeded: deliveryCounts.SUCCEEDED,
        dead: deliveryCounts.DEAD,
        terminal,
      },
    },
    queue,
    attentionRequired: attentionRequiredData,
    recentEvents: recentEventsData,
  });
});

export default router;
