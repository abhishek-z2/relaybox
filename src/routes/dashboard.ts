import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";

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

router.get("/overview", async (req, res) => {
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

  const ownerId = req.auth!.ownerId;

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

  res.json({
    window,
    metrics: {
      events: {
        ingested,
        eventTypes: eventTypes.length,
      },
    },
  });
});

export default router;
