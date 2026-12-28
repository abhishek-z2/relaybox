import { Router } from "express";
import { replayDelivery } from "../deliveries/replay.js";
import { prisma } from "../lib/prisma.js";
import { z } from "zod";
import { requireSession } from "../middleware/require-session.js";
import { requireWorkspace } from "../middleware/require-workspace.js";

const router = Router();

const deliveryListSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(25),
  status: z.enum(["PENDING", "IN_FLIGHT", "SUCCEEDED", "DEAD"]).optional(),
  endpointId: z.string().trim().min(1).optional(),
});

router.get("/:id", requireSession, requireWorkspace, async (req, res) => {
  const deliveryId = req.params.id;

  if (typeof deliveryId !== "string") {
    res.status(400).json({ error: "Invalid delivery ID" });
    return;
  }

  const delivery = await prisma.delivery.findFirst({
    where: {
      id: deliveryId,
      event: {
        is: {
          ownerId: req.workspace!.id,
        },
      },
    },
    include: {
      deliveryAttempts: {
        orderBy: {
          createdAt: "asc",
        },
      },
    },
  });

  if (!delivery) {
    res.status(404).json({
      error: "Delivery not found",
    });
    return;
  }

  res.json({ delivery });
});

router.post(
  "/:id/replay",
  requireSession,
  requireWorkspace,
  async (req, res) => {
    const deliveryId = req.params.id;

    if (typeof deliveryId !== "string") {
      res.status(400).json({ error: "Invalid delivery ID" });
      return;
    }

    const result = await replayDelivery(deliveryId, req.workspace!.id);

    switch (result.status) {
      case "replayed":
        return res.status(200).json({
          message: "Delivery queued for replay",
        });

      case "not_found":
        return res.status(404).json({
          error: "Delivery not found",
        });

      case "not_replayable":
        return res.status(409).json({
          error: "Only DEAD deliveries can be replayed",
        });
    }
  },
);

router.get("/", requireSession, requireWorkspace, async (req, res) => {
  const result = deliveryListSchema.safeParse(req.query);

  if (!result.success) {
    res.status(400).json({
      error: "Invalid delivery query parameters",
      details: result.error.issues,
    });
    return;
  }

  const ownerId = req.workspace!.id;
  const { page, limit, status, endpointId } = result.data;
  const skip = (page - 1) * limit;

  const where = {
    status,
    endpointId,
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
  };

  const [deliveries, total] = await Promise.all([
    prisma.delivery.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: limit,
      select: {
        id: true,
        status: true,
        createdAt: true,
        updatedAt: true,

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
      },
    }),

    prisma.delivery.count({
      where,
    }),
  ]);

  res.json({
    deliveries: deliveries.map(({ _count, ...delivery }) => ({
      ...delivery,
      attemptCount: _count.deliveryAttempts,
    })),

    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
});

export default router;
