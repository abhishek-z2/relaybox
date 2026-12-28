import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import { z } from "zod";
import { requireApiKey } from "../middleware/require-api-key.js";
import { rateLimit } from "../middleware/rate-limit.js";
import { requireSession } from "../middleware/require-session.js";
import { requireWorkspace } from "../middleware/require-workspace.js";

const router = Router();

const createEventSchema = z
  .object({
    eventType: z.string().trim().min(1),
    payload: z.json(),
  })
  .strict();

const idempotencyKeySchema = z.string().trim().min(1).optional();

router.post("/", requireApiKey, rateLimit, async (req, res) => {
  const bodyResult = createEventSchema.safeParse(req.body);

  if (!bodyResult.success) {
    res.status(400).json({
      error: "Invalid request body",
      details: bodyResult.error.issues,
    });
    return;
  }

  const idempotencyKeyResult = idempotencyKeySchema.safeParse(
    req.get("Idempotency-Key"),
  );
  if (!idempotencyKeyResult.success) {
    res.status(400).json({
      error: "Invalid Idempotency-Key header",
      details: idempotencyKeyResult.error.issues,
    });
    return;
  }

  const ownerId = req.auth!.ownerId;
  const idempotencyKey = idempotencyKeyResult.data;
  if (idempotencyKey) {
    const existingEvent = await prisma.event.findUnique({
      where: {
        ownerId_idempotencyKey: {
          ownerId,
          idempotencyKey,
        },
      },
    });
    if (existingEvent) {
      res.status(200).json({
        message: "Event already accepted",
        eventId: existingEvent.id,
      });
      return;
    }
  }
  try {
    const event = await prisma.$transaction(async (tx) => {
      const endpoints = await tx.endpoint.findMany({
        where: {
          ownerId,
          enabled: true,
        },
        select: {
          id: true,
        },
      });
      const event = await tx.event.create({
        data: {
          ownerId,
          eventType: bodyResult.data.eventType,
          payload:
            bodyResult.data.payload === null
              ? Prisma.JsonNull
              : bodyResult.data.payload,
          idempotencyKey: idempotencyKeyResult.data ?? null,
        },
      });

      if (endpoints.length > 0) {
        await tx.delivery.createMany({
          data: endpoints.map((endpoint) => ({
            eventId: event.id,
            endpointId: endpoint.id,
          })),
        });
      }
      return event;
    });

    res.status(202).json({
      message: "Event accepted",
      eventId: event.id,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002" &&
      idempotencyKey
    ) {
      const existingEvent = await prisma.event.findUnique({
        where: {
          ownerId_idempotencyKey: {
            ownerId,
            idempotencyKey,
          },
        },
      });
      if (existingEvent) {
        res.status(200).json({
          message: "Event already accepted",
          eventId: existingEvent.id,
        });
        return;
      }
    }
    throw error;
  }
});

const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  eventType: z.string().trim().min(1).optional(),
});

router.get("/", requireSession, requireWorkspace, async (req, res) => {
  const result = paginationSchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({
      error: "Invalid pagination parameters",
      details: result.error.issues,
    });
    return;
  }

  const ownerId = req.workspace!.id;
  const { page, limit, eventType } = result.data;
  const skip = (page - 1) * limit;

  const where = {
    ownerId,
    ...(eventType ? { eventType } : {}),
  };

  const [events, total] = await Promise.all([
    prisma.event.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: limit,
    }),
    prisma.event.count({
      where,
    }),
  ]);
  res.json({
    events,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
});

router.get("/:id", requireSession, requireWorkspace, async (req, res) => {
  const ownerId = req.workspace!.id;
  const event = await prisma.event.findFirst({
    where: {
      ownerId,
      id: Array.isArray(req.params.id) ? req.params.id[0] : req.params.id,
    },
    include: {
      //include is additive.  in addition to the scalar objects from the top level model (Event)
      deliveries: {
        select: {
          id: true,
          status: true,
          retryCount: true,
          nextAttemptAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });
  if (!event) {
    res.status(404).json({
      error: "Event not found",
    });
    return;
  }
  res.json({ event });
});

export default router;
