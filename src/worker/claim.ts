import { prisma } from "../lib/prisma.js";

const CLAIM_BATCH_SIZE = 5;
const LEASE_DURATION_SECONDS = 60;

type ClaimedRow = {
  id: string;
  claimCount: number;
  previousStatus: "PENDING" | "IN_FLIGHT";
  previousClaimCount: number;
};

export type ClaimedDelivery = {
  id: string;
  claimCount: number;
  eventType: string;
  payload: unknown;
  endpointUrl: string;
  eventId: string;
  eventCreatedAt: Date;
  signingSecret: string;
};

export async function claimDeliveries(): Promise<ClaimedDelivery[]> {
  return prisma.$transaction(async (tx) => {
    const exhausted = await tx.$queryRaw<{ id: string; claimCount: number }[]>`
  WITH candidates AS (
    SELECT "id", "claimCount"
    FROM "Delivery"
    WHERE
      "status" = 'IN_FLIGHT'
      AND "lockedUntil" <= NOW()
      AND "retryCount" >= 8
    ORDER BY "createdAt" ASC
    LIMIT ${CLAIM_BATCH_SIZE}
    FOR UPDATE SKIP LOCKED
  )
  UPDATE "Delivery" AS d
  SET
    "status" = 'DEAD',
    "lockedUntil" = NULL,
    "nextAttemptAt" = NULL,
    "updatedAt" = NOW()
  FROM candidates AS c
  WHERE d."id" = c."id"
  RETURNING d."id", c."claimCount";
`;

    for (const delivery of exhausted) {
      const abandoned = await tx.deliveryAttempt.updateMany({
        where: {
          deliveryId: delivery.id,
          claimCount: delivery.claimCount,
          outcome: null,
        },
        data: {
          outcome: "ABANDONED",
        },
      });

      if (abandoned.count !== 1) {
        throw new Error(
          `Expected one unfinished attempt for exhausted delivery ${delivery.id}, claim ${delivery.claimCount}; found ${abandoned.count}`,
        );
      }
    }
    const deliveries = await tx.$queryRaw<ClaimedRow[]>`
  WITH candidates AS (
    SELECT
      "id",
      "status",
      "claimCount" AS "previousClaimCount"
    FROM "Delivery"
    WHERE
      (
        "status" = 'PENDING'
        AND (
          "nextAttemptAt" IS NULL
          OR "nextAttemptAt" <= NOW()
        )
      )
      OR
      (
        "status" = 'IN_FLIGHT'
        AND "lockedUntil" <= NOW()
        AND "retryCount" < 8
      )
    ORDER BY "createdAt" ASC
    LIMIT ${CLAIM_BATCH_SIZE}
    FOR UPDATE SKIP LOCKED
  )
  UPDATE "Delivery" AS d
  SET
    "status" = 'IN_FLIGHT',
    "claimCount" = d."claimCount" + 1,
    "retryCount" = d."retryCount" +
      CASE WHEN c."status" = 'IN_FLIGHT' THEN 1 ELSE 0 END,
    "lockedUntil" = NOW() + (${LEASE_DURATION_SECONDS} * INTERVAL '1 second'),
    "updatedAt" = NOW()
  FROM candidates AS c
  WHERE d."id" = c."id"
  RETURNING
    d."id",
    d."claimCount",
    c."status" AS "previousStatus",
    c."previousClaimCount";
`;
    if (deliveries.length === 0) {
      return [];
    }

    for (const delivery of deliveries) {
      if (delivery.previousStatus !== "IN_FLIGHT") {
        continue;
      }
      const abandoned = await tx.deliveryAttempt.updateMany({
        where: {
          deliveryId: delivery.id,
          claimCount: delivery.previousClaimCount,
          outcome: null,
        },
        data: {
          outcome: "ABANDONED",
        },
      });
      if (abandoned.count !== 1) {
        throw new Error(
          `Expected one unfinished attempt for delivery ${delivery.id}, claim ${delivery.previousClaimCount}; found ${abandoned.count}`,
        );
      }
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
            id: true,
            eventType: true,
            payload: true,
            createdAt: true,
          },
        },
        endpoint: {
          select: {
            url: true,
            signingSecret: true,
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
        eventId: detail.event.id,
        eventCreatedAt: detail.event.createdAt,
        signingSecret: detail.endpoint.signingSecret,
      };
    });
  });
}
