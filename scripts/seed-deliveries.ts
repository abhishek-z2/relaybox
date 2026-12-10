import { prisma } from "../src/lib/prisma.js";

async function main() {
  const [ownerId, endpointId, receiverPath = "/200", retryCountArg = "0"] =
    process.argv.slice(2);

  if (!ownerId || !endpointId) {
    throw new Error(
      "Usage: npm run seed:deliveries -- <ownerId> <endpointId> [receiverPath] [retryCount]",
    );
  }

  const retryCount = Number(retryCountArg);

  if (!Number.isInteger(retryCount) || retryCount < 0 || retryCount > 8) {
    throw new Error("retryCount must be an integer between 0 and 8.");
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

  const event = await prisma.event.create({
    data: {
      ownerId,
      eventType: "worker.test",
      payload: {
        message: "M4 integration test",
        receiverPath,
      },
      deliveries: {
        create: {
          endpointId,
          retryCount,
        },
      },
    },
    include: {
      deliveries: true,
    },
  });

  console.log("Created test delivery:");
  console.log({
    eventId: event.id,
    deliveryId: event.deliveries[0].id,
    receiverPath,
    retryCount,
  });
}

await main()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
