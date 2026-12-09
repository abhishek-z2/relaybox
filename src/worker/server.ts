import { runWorker } from "./worker.js";
import { prisma } from "../lib/prisma.js";

runWorker()
  .catch((error) => {
    console.error("[worker] Fatal error:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
