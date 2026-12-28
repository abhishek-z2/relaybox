import { Router } from "express";
import { z } from "zod";

import { prisma } from "../lib/prisma.js";
import { requireSession } from "../middleware/require-session.js";

const router = Router();

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(100),
});

router.post("/", requireSession, async (req, res) => {
  const parsed = createWorkspaceSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid workspace name",
    });
    return;
  }

  const userId = req.session!.user.id;

  const membership = await prisma.$transaction(async (tx) => {
    const owner = await tx.owner.create({
      data: {
        name: parsed.data.name,
      },
    });

    return tx.membership.create({
      data: {
        userId,
        ownerId: owner.id,
        role: "OWNER",
      },
      select: {
        id: true,
        role: true,
        createdAt: true,
        owner: {
          select: {
            id: true,
            name: true,
            createdAt: true,
          },
        },
      },
    });
  });

  res.status(201).json({
    workspace: membership.owner,
    membership: {
      id: membership.id,
      role: membership.role,
      createdAt: membership.createdAt,
    },
  });
});

router.get("/", requireSession, async (req, res) => {
  const userId = req.session!.user.id;

  const memberships = await prisma.membership.findMany({
    where: {
      userId,
    },
    orderBy: {
      createdAt: "asc",
    },
    select: {
      id: true,
      role: true,
      createdAt: true,
      owner: {
        select: {
          id: true,
          name: true,
          createdAt: true,
        },
      },
    },
  });

  const workspaces = memberships.map((membership) => ({
    ...membership.owner,
    membership: {
      id: membership.id,
      role: membership.role,
      createdAt: membership.createdAt,
    },
  }));

  res.json({ workspaces });
});

export default router;
