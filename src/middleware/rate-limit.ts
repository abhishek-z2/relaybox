import type { RequestHandler } from "express";
import { consumeRateLimit } from "../lib/rate-limit.js";

interface RateLimitOptions {
  limit?: number;
  windowMs?: number;
}

export function createRateLimitMiddleware({
  limit = 100,
  windowMs = 60_000,
}: RateLimitOptions = {}): RequestHandler {
  return async (req, res, next) => {
    const apiKeyId = req.auth?.apiKeyId;

    if (!apiKeyId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    try {
      const result = await consumeRateLimit(apiKeyId, limit, windowMs);

      res.setHeader("RateLimit-Limit", result.limit);
      res.setHeader("RateLimit-Remaining", result.remaining);

      if (!result.allowed) {
        res.status(429).json({
          error: "Rate limit exceeded",
          limit: result.limit,
          remaining: result.remaining,
        });
        return;
      }

      next();
    } catch (error) {
      console.error("[rate-limit] Redis error:", error);

      res.status(503).json({
        error: "Service temporarily unavailable",
      });
    }
  };
}

export const rateLimit = createRateLimitMiddleware();
