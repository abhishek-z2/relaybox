import type { RequestHandler } from "express";

import { prisma } from "../lib/prisma.js";

export const requireWorkspace: RequestHandler = async (req, res, next) => {
  const userId = req.session?.user.id;

  if (!userId) {
    res.status(401).json({
      error: "Unauthorized",
    });
    return;
  }

  const workspaceId = req.get("X-Workspace-Id");

  if (!workspaceId) {
    res.status(400).json({
      error: "Workspace ID required",
    });
    return;
  }

  const membership = await prisma.membership.findUnique({
    where: {
      userId_ownerId: {
        userId,
        ownerId: workspaceId,
      },
    },
    select: {
      id: true,
      role: true,
      ownerId: true,
    },
  });

  if (!membership) {
    res.status(403).json({
      error: "You do not have access to this workspace",
    });
    return;
  }

  req.workspace = {
    id: membership.ownerId,
    membershipId: membership.id,
    role: membership.role,
  };

  next();
};
