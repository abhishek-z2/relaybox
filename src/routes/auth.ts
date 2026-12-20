import { Router } from "express";

const router = Router();

router.get("/validate", (req, res) => {
  res.json({
    ownerId: req.auth!.ownerId,
  });
});

export default router;
