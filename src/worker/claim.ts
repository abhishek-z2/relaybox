import { prisma } from "../lib/prisma.js";

const CLAIM_BATCH_SIZE = 5;
const LEASE_DURATION_SECONDS = 60;

type ClaimedRow = {
  id: string;
  claimCount: number;
};

export type ClaimedDelivery = {
  id: string;
  claimCount: number;
  eventType: string;
  payload: unknown;
  endpointUrl: string;
};

export async function claimDeliveries(): Promise<ClaimedDelivery[]> {
  return prisma.$transaction(async (tx) => {
    const deliveries = await tx.$queryRaw<ClaimedRow[]>`
      WITH candidates AS (
        SELECT "id"
        FROM "Delivery"
        WHERE
          "status" = 'PENDING'
          AND (
            "nextAttemptAt" IS NULL
            OR "nextAttemptAt" <= NOW()
          )
        ORDER BY "createdAt" ASC
        LIMIT ${CLAIM_BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "Delivery" AS d
      SET
        "status" = 'IN_FLIGHT',
        "claimCount" = d."claimCount" + 1,
        "lockedUntil" = NOW() + (${LEASE_DURATION_SECONDS} * INTERVAL '1 second'),
        "updatedAt" = NOW()
      FROM candidates AS c
      WHERE d."id" = c."id"
      RETURNING d."id", d."claimCount";
    `;

    if (deliveries.length === 0) {
      return [];
    }

    await tx.deliveryAttempt.createMany({
      data: deliveries.map((delivery) => ({
        deliveryId: delivery.id,
        claimCount: delivery.claimCount,
      })),
    });

    const details = await tx.delivery.findMany({
      where: {
        id: { in: deliveries.map((delivery) => delivery.id) },
      },
      select: {
        id: true,
        event: {
          select: {
            eventType: true,
            payload: true,
          },
        },
        endpoint: {
          select: {
            url: true,
          },
        },
      },
    });

    const detailsById = new Map(details.map((detail) => [detail.id, detail]));

    return deliveries.map((delivery) => {
      const detail = detailsById.get(delivery.id);

      if (!detail) {
        throw new Error(`Claimed delivery ${delivery.id} was not found`);
      }

      return {
        id: delivery.id,
        claimCount: delivery.claimCount,
        eventType: detail.event.eventType,
        payload: detail.event.payload,
        endpointUrl: detail.endpoint.url,
      };
    });
  });
}
