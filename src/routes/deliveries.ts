import { Router } from "express";
import { requireApiKey } from "../middleware/require-api-key.js";
import { replayDelivery } from "../deliveries/replay.js";

const router = Router();

router.use(requireApiKey);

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
