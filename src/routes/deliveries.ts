import { Router } from "express";
import { replayDelivery } from "../deliveries/replay.js";
import { prisma } from "../lib/prisma.js";

const router = Router();

router.get("/:id", async (req, res) => {
  const delivery = await prisma.delivery.findFirst({
    where: {
      id: req.params.id,
      event: {
        is: {
          ownerId: req.auth!.ownerId,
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
router.post("/:id/replay", async (req, res) => {
  const result = await replayDelivery(req.params.id, req.auth!.ownerId);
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
});

export default router;
