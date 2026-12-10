import { prisma } from "../lib/prisma.js";
import { calculateRetryDelayMs } from "./retry-policy.js";
import type { DeliveryClassification } from "./classify.js";

const MAX_RETRIES = 8;

type FinishDeliveryInput = {
  deliveryId: string;
  claimCount: number;
  classification: DeliveryClassification;
  durationMs: number;
};

type LockedDelivery = {
  retryCount: number;
};

export async function finishDelivery(
  input: FinishDeliveryInput,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const deliveries = await tx.$queryRaw<LockedDelivery[]>`
      SELECT "retryCount"
      FROM "Delivery"
      WHERE
        "id" = ${input.deliveryId}
        AND "claimCount" = ${input.claimCount}
        AND "status" = 'IN_FLIGHT'
        AND "lockedUntil" > NOW()
      FOR UPDATE;
    `;
    if (deliveries.length === 0) return false;

    const { retryCount } = deliveries[0];

    let outcome: "SUCCESS" | "RETRYABLE_FAILURE" | "PERMANENT_FAILURE";
    let httpStatus: number | null;
    let error: string | null;

    if (input.classification.kind === "SUCCESS") {
      ((outcome = "SUCCESS"),
        (httpStatus = input.classification.httpStatus),
        (error = null));
      await tx.delivery.update({
        where: {
          id: input.deliveryId,
        },
        data: {
          status: "SUCCEEDED",
          nextAttemptAt: null,
          lockedUntil: null,
        },
      });
    } else if (input.classification.kind === "PERMANENT_FAILURE") {
      outcome = "PERMANENT_FAILURE";
      httpStatus = input.classification.httpStatus;
      error = input.classification.error;

      await tx.delivery.update({
        where: {
          id: input.deliveryId,
        },
        data: {
          status: "DEAD",
          nextAttemptAt: null,
          lockedUntil: null,
        },
      });
    } else {
      outcome = "RETRYABLE_FAILURE";
      httpStatus = input.classification.httpStatus;
      error = input.classification.error;

      if (retryCount >= MAX_RETRIES) {
        await tx.delivery.update({
          where: { id: input.deliveryId },
          data: {
            status: "DEAD",
            nextAttemptAt: null,
            lockedUntil: null,
          },
        });
      } else {
        const delayMs = calculateRetryDelayMs(
          retryCount,
          input.classification.retryAfter,
        );
        await tx.$executeRaw`
  UPDATE "Delivery"
          SET
            "status" = 'PENDING',
            "retryCount" = "retryCount" + 1,
            "nextAttemptAt" = NOW() + (${delayMs} * INTERVAL '1 millisecond'),
            "lockedUntil" = NULL,
            "updatedAt" = NOW()
          WHERE "id" = ${input.deliveryId};
`;
      }
    }

    const attempt = await tx.deliveryAttempt.updateMany({
      where: {
        deliveryId: input.deliveryId,
        claimCount: input.claimCount,
        outcome: null,
      },
      data: {
        outcome,
        httpStatus,
        durationMs: input.durationMs,
        error,
      },
    });
    if (attempt.count !== 1) {
      throw new Error(
        `Expected one unfinished attempt for delivery ${input.deliveryId}, claim ${input.claimCount}; found ${attempt.count}`,
      );
    }
    return true;
  });
}
