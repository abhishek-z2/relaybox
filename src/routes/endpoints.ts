import { randomBytes } from "node:crypto";
import { Router } from "express";
import z from "zod";
import { prisma } from "../lib/prisma.js";
import { requireApiKey } from "../middleware/require-api-key.js";
import { resolveAndValidate } from "../lib/ssrf.js";

const router = Router();

router.use(requireApiKey);

function isHttpUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

const createEndpointSchema = z
  .object({
    url: z.string().url().refine(isHttpUrl, {
      message: "URL must use HTTP or HTTPS",
    }),
  })
  .strict();

router.post("/", async (req, res) => {
  const result = createEndpointSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      error: "Invalid request body",
      details: result.error.issues,
    });

    return;
  }
  try {
    await resolveAndValidate(result.data.url);
  } catch {
    return res.status(400).json({
      error: "Endpoint URL could not be safely validated",
    });
  }
  const signingSecret = randomBytes(32).toString("base64url");
  const endpoint = await prisma.endpoint.create({
    data: {
      url: result.data.url,
      signingSecret,
      ownerId: req.auth!.ownerId,
    },
    select: {
      id: true,
      url: true,
      enabled: true,
      createdAt: true,
    },
  });
  res.status(201).json({
    ...endpoint,
    signingSecret,
  });
});

router.get("/", async (req, res) => {
  const endpoints = await prisma.endpoint.findMany({
    where: {
      ownerId: req.auth!.ownerId,
    },
    select: {
      id: true,
      url: true,
      enabled: true,
      createdAt: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
  res.json({ endpoints });
});

const updateEndpointSchema = z
  .object({
    enabled: z.boolean(),
  })
  .strict();

router.patch("/:id", async (req, res) => {
  const result = updateEndpointSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      error: "Invalid request body",
      details: result.error.issues,
    });
    return;
  }
  const endpoint = await prisma.endpoint.updateMany({
    // updateMany cause normal 'update' can have only a single id
    where: {
      id: req.params.id,
      ownerId: req.auth!.ownerId,
    },
    data: {
      enabled: result.data.enabled,
    },
  });

  if (endpoint.count === 0) {
    res.status(404).json({ error: "Endpoint not found" });
    return;
  }
  const updatedEndpoint = await prisma.endpoint.findFirst({
    where: {
      id: req.params.id,
      ownerId: req.auth!.ownerId,
    },
    select: {
      id: true,
      url: true,
      enabled: true,
      createdAt: true,
    },
  });
  res.json(updatedEndpoint);
});

router.delete("/:id", async (req, res) => {
  const result = await prisma.endpoint.updateMany({
    where: {
      id: req.params.id,
      ownerId: req.auth!.ownerId,
    },
    data: {
      enabled: false,
    },
  });

  if (result.count === 0) {
    res.status(404).json({ error: "Endpoint not found" });
    return;
  }

  res.status(204).send();
});

export default router;
