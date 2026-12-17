import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma.js";

const BATCH_SIZE = 1_000;

const counts = {
  SUCCEEDED: 10_000,
  DEAD: 5_000,
  DUE_PENDING: 2_000,
  FUTURE_PENDING: 2_000,
  EXPIRED_RETRYABLE: 1_000,
  EXPIRED_EXHAUSTED: 250,
  ACTIVE_EXHAUSTED: 250,
  ACTIVE_IN_FLIGHT: 1_000,
};

type Category = keyof typeof counts;

type BenchmarkRow = {
  category: Category;
  status: "SUCCEEDED" | "DEAD" | "PENDING" | "IN_FLIGHT";
  retryCount: number;
  nextAttemptAt: Date | null;
  lockedUntil: Date | null;
};

function buildRows(): BenchmarkRow[] {
  const now = Date.now();

  const definitions: Record<Category, Omit<BenchmarkRow, "category">> = {
    SUCCEEDED: {
      status: "SUCCEEDED",
      retryCount: 0,
      nextAttemptAt: null,
      lockedUntil: null,
    },
    DEAD: {
      status: "DEAD",
      retryCount: 8,
      nextAttemptAt: null,
      lockedUntil: null,
    },
    DUE_PENDING: {
      status: "PENDING",
      retryCount: 0,
      nextAttemptAt: new Date(now - 60_000),
      lockedUntil: null,
    },
    FUTURE_PENDING: {
      status: "PENDING",
      retryCount: 0,
      nextAttemptAt: new Date(now + 3_600_000),
      lockedUntil: null,
    },
    EXPIRED_RETRYABLE: {
      status: "IN_FLIGHT",
      retryCount: 2,
      nextAttemptAt: null,
      lockedUntil: new Date(now - 60_000),
    },
    EXPIRED_EXHAUSTED: {
      status: "IN_FLIGHT",
      retryCount: 8,
      nextAttemptAt: null,
      lockedUntil: new Date(now - 60_000),
    },
    ACTIVE_IN_FLIGHT: {
      status: "IN_FLIGHT",
      retryCount: 1,
      nextAttemptAt: null,
      lockedUntil: new Date(now + 3_600_000),
    },
    ACTIVE_EXHAUSTED: {
      status: "IN_FLIGHT",
      retryCount: 8,
      nextAttemptAt: null,
      lockedUntil: new Date(now + 3_600_000),
    },
  };

  const rows = (Object.entries(counts) as [Category, number][]).flatMap(
    ([category, count]) =>
      Array.from({ length: count }, () => ({
        category,
        ...definitions[category],
      })),
  );

  // Deterministic shuffle: mix delivery categories while keeping
  // the benchmark dataset reproducible in structure.
  let seed = 42;

  for (let i = rows.length - 1; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }

  return rows;
}

async function main() {
  const [ownerId, endpointId] = process.argv.slice(2);

  if (!ownerId || !endpointId) {
    throw new Error(
      "Usage: npx tsx scripts/benchmark-deliveries.ts <ownerId> <endpointId>",
    );
  }

  const endpoint = await prisma.endpoint.findFirst({
    where: {
      id: endpointId,
      ownerId,
      enabled: true,
    },
  });

  if (!endpoint) {
    throw new Error(
      "Endpoint not found, disabled, or does not belong to owner.",
    );
  }

  const rows = buildRows();
  const runId = randomUUID();
  const now = Date.now();

  const categoryPositions = new Map<Category, number>();

  const createdAt = rows.map((row, i) => {
    if (
      row.category !== "ACTIVE_EXHAUSTED" &&
      row.category !== "EXPIRED_EXHAUSTED"
    ) {
      return new Date(now - (rows.length - i) * 1_000);
    }

    const position = categoryPositions.get(row.category) ?? 0;
    categoryPositions.set(row.category, position + 1);

    const offset =
      row.category === "ACTIVE_EXHAUSTED"
        ? rows.length + position + 1
        : position + 1;

    return new Date(now - offset * 1_000);
  });

  const events = rows.map((row, i) => ({
    id: `bench_evt_${runId}_${i}`,
    ownerId,
    eventType: "benchmark.delivery_claim",
    payload: {
      benchmark: true,
      runId,
      category: row.category,
    },
    createdAt: createdAt[i],
  }));

  const deliveries = rows.map((row, i) => ({
    id: `bench_del_${runId}_${i}`,
    eventId: events[i].id,
    endpointId,
    status: row.status,
    retryCount: row.retryCount,
    nextAttemptAt: row.nextAttemptAt,
    lockedUntil: row.lockedUntil,
    createdAt: events[i].createdAt,
    updatedAt: events[i].createdAt,
  }));

  await prisma.$transaction(
    async (tx) => {
      for (let i = 0; i < events.length; i += BATCH_SIZE) {
        await tx.event.createMany({
          data: events.slice(i, i + BATCH_SIZE),
        });
      }

      for (let i = 0; i < deliveries.length; i += BATCH_SIZE) {
        await tx.delivery.createMany({
          data: deliveries.slice(i, i + BATCH_SIZE),
        });
      }
    },
    {
      maxWait: 10_000,
      timeout: 60_000,
    },
  );

  console.log("Benchmark dataset created.");
  console.log({ runId, total: rows.length, counts });
}

await main()
  .catch((error) => {
    console.error("Benchmark seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
