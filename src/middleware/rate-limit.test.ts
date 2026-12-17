import { describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";

import { createRateLimitMiddleware } from "./rate-limit.js";
import { redis } from "../lib/redis.js";
import { consumeRateLimit } from "../lib/rate-limit.js";

async function seedRateLimitState(
  apiKeyId: string,
  windowMs: number,
  windowsAgo: number,
  currentCount: number,
  previousCount: number,
) {
  const key = `relaybox:rate-limit:${apiKeyId}`;

  const script = `
    local time = redis.call('TIME')
    local now_ms = tonumber(time[1]) * 1000
      + math.floor(tonumber(time[2]) / 1000)

    local window_ms = tonumber(ARGV[1])
    local window_id = math.floor(now_ms / window_ms)
    local elapsed_ms = now_ms - (window_id * window_ms)

    redis.call('HSET', KEYS[1],
      'window', window_id - tonumber(ARGV[2]),
      'current', ARGV[3],
      'previous', ARGV[4]
    )

    redis.call('PEXPIRE', KEYS[1], window_ms * 2)

    return { window_id, elapsed_ms }
  `;

  const result = await redis.eval(script, {
    keys: [key],
    arguments: [
      String(windowMs),
      String(windowsAgo),
      String(currentCount),
      String(previousCount),
    ],
  });

  const [windowId, elapsedMs] = result as number[];

  return { key, windowId, elapsedMs };
}

describe("rateLimit middleware", () => {
  it("allows requests up to the limit and rejects subsequent requests", async () => {
    const apiKeyId = randomUUID();
    const redisKey = `relaybox:rate-limit:${apiKeyId}`;

    const app = express();

    // Simulate successful authentication.
    app.use((req, _res, next) => {
      req.auth = {
        apiKeyId,
        ownerId: "test-owner",
      };
      next();
    });

    app.use(
      createRateLimitMiddleware({
        limit: 2,
        windowMs: 60_000,
      }),
    );

    app.get("/resource", (_req, res) => {
      res.status(200).json({ message: "ok" });
    });

    try {
      const first = await request(app).get("/resource");

      expect(first.status).toBe(200);
      expect(first.headers["ratelimit-limit"]).toBe("2");
      expect(first.headers["ratelimit-remaining"]).toBe("1");

      const second = await request(app).get("/resource");

      expect(second.status).toBe(200);
      expect(second.headers["ratelimit-remaining"]).toBe("0");

      const third = await request(app).get("/resource");

      expect(third.status).toBe(429);
      expect(third.body).toEqual({
        error: "Rate limit exceeded",
        limit: 2,
        remaining: 0,
      });
      expect(third.headers["ratelimit-remaining"]).toBe("0");
    } finally {
      await redis.del(redisKey);
    }
  });

  it("maintains independent limits for different API keys", async () => {
    const firstApiKeyId = randomUUID();
    const secondApiKeyId = randomUUID();

    const app = express();

    app.use((req, _res, next) => {
      const apiKeyId = req.get("x-api-key-id");

      req.auth = {
        apiKeyId: apiKeyId!,
        ownerId: "test-owner",
      };

      next();
    });

    app.use(
      createRateLimitMiddleware({
        limit: 1,
        windowMs: 60_000,
      }),
    );

    app.get("/resource", (_req, res) => {
      res.status(200).json({ message: "ok" });
    });

    try {
      const firstKeyRequest = () =>
        request(app).get("/resource").set("x-api-key-id", firstApiKeyId);

      const secondKeyRequest = () =>
        request(app).get("/resource").set("x-api-key-id", secondApiKeyId);

      expect((await firstKeyRequest()).status).toBe(200);
      expect((await firstKeyRequest()).status).toBe(429);

      // The second key has its own independent quota.
      expect((await secondKeyRequest()).status).toBe(200);
      expect((await secondKeyRequest()).status).toBe(429);
    } finally {
      await redis.del([
        `relaybox:rate-limit:${firstApiKeyId}`,
        `relaybox:rate-limit:${secondApiKeyId}`,
      ]);
    }
  });
  it("does not consume quota for unauthenticated requests", async () => {
    const apiKeyId = randomUUID();
    const redisKey = `relaybox:rate-limit:${apiKeyId}`;

    const app = express();

    // Simulate authentication running before rate limiting.
    app.use((req, res, next) => {
      if (req.get("authorization") !== "Bearer valid-test-key") {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      req.auth = {
        apiKeyId,
        ownerId: "test-owner",
      };

      next();
    });

    app.use(
      createRateLimitMiddleware({
        limit: 1,
        windowMs: 60_000,
      }),
    );

    app.get("/resource", (_req, res) => {
      res.status(200).json({ message: "ok" });
    });

    try {
      // Rejected by authentication, before reaching the limiter.
      const unauthenticated = await request(app).get("/resource");
      expect(unauthenticated.status).toBe(401);

      // The authenticated request should still have its full quota.
      const authenticated = await request(app)
        .get("/resource")
        .set("authorization", "Bearer valid-test-key");

      expect(authenticated.status).toBe(200);
      expect(authenticated.headers["ratelimit-remaining"]).toBe("0");

      // The quota is now exhausted.
      const nextRequest = await request(app)
        .get("/resource")
        .set("authorization", "Bearer valid-test-key");

      expect(nextRequest.status).toBe(429);
    } finally {
      await redis.del(redisKey);
    }
  });

  it("returns 503 when Redis is unavailable", async () => {
    const apiKeyId = randomUUID();

    const app = express();

    app.use((req, _res, next) => {
      req.auth = {
        apiKeyId,
        ownerId: "test-owner",
      };
      next();
    });

    app.use(
      createRateLimitMiddleware({
        limit: 2,
        windowMs: 60_000,
      }),
    );

    app.get("/resource", (_req, res) => {
      res.status(200).json({ message: "ok" });
    });

    // Close the Redis client to simulate an unavailable connection.
    await redis.quit();

    try {
      const response = await request(app).get("/resource");

      expect(response.status).toBe(503);
      expect(response.body).toEqual({
        error: "Service temporarily unavailable",
      });
    } finally {
      // Restore the connection for subsequent tests.
      if (!redis.isOpen) {
        await redis.connect();
      }
    }
  });
  it("does not increment the counter for rejected requests", async () => {
    const apiKeyId = randomUUID();
    const redisKey = `relaybox:rate-limit:${apiKeyId}`;

    try {
      expect((await consumeRateLimit(apiKeyId, 2, 60_000)).allowed).toBe(true);
      expect((await consumeRateLimit(apiKeyId, 2, 60_000)).allowed).toBe(true);

      expect((await consumeRateLimit(apiKeyId, 2, 60_000)).allowed).toBe(false);
      expect((await consumeRateLimit(apiKeyId, 2, 60_000)).allowed).toBe(false);

      const storedCount = await redis.hGet(redisKey, "current");

      expect(storedCount).toBe("2");
    } finally {
      await redis.del(redisKey);
    }
  });

  it("calculates the weighted contribution of the previous window", async () => {
    const apiKeyId = randomUUID();
    const windowMs = 60_000;

    const { key, elapsedMs } = await seedRateLimitState(
      apiKeyId,
      windowMs,
      1,
      4,
      0,
    );

    try {
      const result = await consumeRateLimit(apiKeyId, 100, windowMs);

      const expectedEstimate = 1 + 4 * ((windowMs - elapsedMs) / windowMs);

      expect(result.allowed).toBe(true);
      expect(result.estimatedCount).toBeCloseTo(expectedEstimate, 1);
    } finally {
      await redis.del(key);
    }
  });
  it("moves the previous window's current count into the previous bucket", async () => {
    const apiKeyId = randomUUID();
    const windowMs = 60_000;

    const { key, windowId } = await seedRateLimitState(
      apiKeyId,
      windowMs,
      1,
      4,
      2,
    );

    try {
      const result = await consumeRateLimit(apiKeyId, 100, windowMs);

      expect(result.allowed).toBe(true);

      const storedWindow = await redis.hGet(key, "window");
      const currentCount = await redis.hGet(key, "current");
      const previousCount = await redis.hGet(key, "previous");

      expect(storedWindow).toBe(String(windowId));
      expect(currentCount).toBe("1");
      expect(previousCount).toBe("4");
    } finally {
      await redis.del(key);
    }
  });
  it("discards counts from windows older than the previous window", async () => {
    const apiKeyId = randomUUID();
    const windowMs = 60_000;

    const { key, windowId } = await seedRateLimitState(
      apiKeyId,
      windowMs,
      2,
      4,
      3,
    );

    try {
      const result = await consumeRateLimit(apiKeyId, 100, windowMs);

      expect(result.allowed).toBe(true);

      const storedWindow = await redis.hGet(key, "window");
      const currentCount = await redis.hGet(key, "current");
      const previousCount = await redis.hGet(key, "previous");

      expect(storedWindow).toBe(String(windowId));
      expect(currentCount).toBe("1");
      expect(previousCount).toBe("0");
    } finally {
      await redis.del(key);
    }
  });
});
