import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireWorkspace } from "../middleware/require-workspace.js";
import { requireSession } from "../middleware/require-session.js";
import { randomBytes } from "node:crypto";
import { hashApiKey } from "../lib/api-keys.js";

const apiKeyRouter = Router();

apiKeyRouter.use(requireSession, requireWorkspace);

apiKeyRouter.get("/", async (req, res) => {
  const apiKeys = await prisma.apiKey.findMany({
    where: {
      ownerId: req.workspace!.id,
    },
    select: {
      id: true,
      createdAt: true,
      revokedAt: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return res.status(200).json({ apiKeys });
});

apiKeyRouter.post("/", async (req, res) => {
  if (req.workspace!.role !== "OWNER") {
    return res.status(403).json({ error: "Forbidden" });
  }

  const rawKey = randomBytes(32).toString("base64url");

  const apiKey = await prisma.apiKey.create({
    data: {
      ownerId: req.workspace!.id,
      keyHash: hashApiKey(rawKey),
    },
    select: {
      id: true,
      createdAt: true,
    },
  });

  return res.status(201).json({
    ...apiKey,
    apiKey: rawKey,
  });
});

apiKeyRouter.delete("/:id", async (req, res) => {
  if (req.workspace!.role !== "OWNER") {
    return res.status(403).json({ error: "Forbidden" });
  }

  const result = await prisma.apiKey.updateMany({
    where: {
      id: req.params.id,
      ownerId: req.workspace!.id,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return res.status(404).json({ error: "API key not found" });
  }

  return res.sendStatus(204);
});

export default apiKeyRouter;
