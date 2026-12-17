import app from "./app.js";
import { env } from "./config/env.js";
import { redis } from "./lib/redis.js";
import { prisma } from "./lib/prisma.js";

async function startServer() {
  await redis.connect();

  const server = app.listen(env.PORT, () => {
    console.log(`relaybox is running on port ${env.PORT}`);
  });

  let isShuttingDown = false;

  const shutdown = (signal: NodeJS.Signals) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`[api] Received ${signal}. Shutting down...`);

    server.close(async (error) => {
      const errors: unknown[] = [];

      if (error) errors.push(error);

      try {
        if (redis.isOpen) {
          await redis.quit();
        }
      } catch (error) {
        errors.push(error);
      }

      try {
        await prisma.$disconnect();
      } catch (error) {
        errors.push(error);
      }

      if (errors.length > 0) {
        console.error("[api] Shutdown errors:", errors);
        process.exitCode = 1;
        return;
      }

      console.log("[api] Shutdown complete");
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch(async (error) => {
  console.error("[api] Startup failed:", error);

  if (redis.isOpen) {
    await redis.quit();
  }

  await prisma.$disconnect();
  process.exitCode = 1;
});
