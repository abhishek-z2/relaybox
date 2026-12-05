import type { RequestHandler } from "express";
import { findValidApiKey } from "../lib/api-keys.js";

export const requireApiKey: RequestHandler = async (req, res, next) => {
  const authorization = req.get("authorization");
  if (!authorization) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const match = authorization.match(/^Bearer\s+(\S+)$/i); // returns null or array with metadata
  if (!match) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const rawKey = match[1]; // first capture group at index 1
  const apiKey = await findValidApiKey(rawKey);

  if (!apiKey) {
    res.status(401).json({
      error: "Unauthorized",
    });
    return;
  }

  req.auth = {
    apiKeyId: apiKey.id,
    ownerId: apiKey.ownerId,
  };
  next();
};
