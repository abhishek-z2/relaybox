import { prisma } from "../src/lib/prisma.js";

async function main() {
  const [ownerId, endpointId] = process.argv.slice(2);

  if (!ownerId || !endpointId) {
    throw new Error("Usage: npm run seed:deliveries -- <ownerId> <endpointId>");
  }

  const endpoint = await prisma.endpoint.findFirst({
    where: {
      id: endpointId,
      ownerId: ownerId,
      enabled: true,
    },
  });
  if (!endpoint) {
    throw new Error(
      "Endpoint not found, disabled, or does not belong to owner.",
    );
  }
  const count = 100;
  await prisma.$transaction(async (tx) => {
    for (let i = 1; i <= count; i++) {
      await tx.event.create({
        data: {
          ownerId,
          eventType: "worker.test",
          payload: {
            sequence: i,
            message: `Worker concurrency test ${i}`,
          },
          deliveries: {
            create: {
              endpointId,
            },
          },
        },
      });
    }
  });
  console.log(`Successfully created ${count} test deliveries.`);
}

await main()
  .catch((error) => {
    console.error("Seeding failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
