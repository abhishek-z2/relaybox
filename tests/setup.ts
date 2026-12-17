import { beforeAll, afterAll } from "vitest";
import { redis } from "../src/lib/redis.js";

beforeAll(async () => {
  if (!redis.isOpen) {
    await redis.connect();
  }
});

afterAll(async () => {
  if (redis.isOpen) {
    await redis.quit();
  }
});
