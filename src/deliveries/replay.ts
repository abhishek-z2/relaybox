import { prisma } from "../lib/prisma.js";

type ReplayResult =
  | { status: "replayed" }
  | { status: "not_found" }
  | { status: "not_replayable" };

export async function replayDelivery(
  deliveryId: string,
  ownerId: string,
): Promise<ReplayResult> {
  const delivery = await prisma.delivery.findFirst({
    where: {
      id: deliveryId,
      event: {
        ownerId,
      },
    },
    select: {
      id: true,
      status: true,
    },
  });

  if (!delivery) {
    return { status: "not_found" };
  }
  if (delivery.status !== "DEAD") {
    return { status: "not_replayable" };
  }

  const updatedCount = await prisma.$executeRaw`
  UPDATE "Delivery"
  SET
    "status" = 'PENDING',
    "retryCount" = 0,
    "nextAttemptAt" = NOW(),
    "lockedUntil" = NULL
  WHERE
    "id" = ${deliveryId}
    AND "status" = 'DEAD'
`;

  if (updatedCount === 0) {
    return { status: "not_replayable" };
  }
  return { status: "replayed" };
}
