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

export async function finishDelivery(
  input: FinishDeliveryInput,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // 1. Read retryCount to determine the next transition.
    const delivery = await tx.delivery.findUnique({
      where: { id: input.deliveryId },
      select: { retryCount: true },
    });

    if (!delivery) return false;

    const { retryCount } = delivery;

    // 2. Calculate the intended delivery and attempt outcomes.
    let outcome: "SUCCESS" | "RETRYABLE_FAILURE" | "PERMANENT_FAILURE";

    let httpStatus: number | null;
    let error: string | null;

    let nextStatus: "SUCCEEDED" | "PENDING" | "DEAD";
    let retryDelayMs: number | null = null;
    let nextRetryCount = retryCount;

    if (input.classification.kind === "SUCCESS") {
      outcome = "SUCCESS";
      httpStatus = input.classification.httpStatus;
      error = null;
      nextStatus = "SUCCEEDED";
    } else if (input.classification.kind === "PERMANENT_FAILURE") {
      outcome = "PERMANENT_FAILURE";
      httpStatus = input.classification.httpStatus;
      error = input.classification.error;
      nextStatus = "DEAD";
    } else {
      outcome = "RETRYABLE_FAILURE";
      httpStatus = input.classification.httpStatus;
      error = input.classification.error;

      if (retryCount >= MAX_RETRIES) {
        nextStatus = "DEAD";
      } else {
        const delayMs = calculateRetryDelayMs(
          retryCount,
          input.classification.retryAfter,
        );

        nextStatus = "PENDING";
        retryDelayMs = delayMs;
        nextRetryCount += 1;
      }
    }

    // 3. Attempt a fenced update of the delivery.
    const updated = await tx.$queryRaw<{ id: string }[]>`
  UPDATE "Delivery"
  SET
    "status" = ${nextStatus}::"DeliveryStatus",
    "retryCount" = ${nextRetryCount},
    "nextAttemptAt" = CASE
      WHEN ${retryDelayMs}::integer IS NULL THEN NULL
      ELSE NOW() + (${retryDelayMs} * INTERVAL '1 millisecond')
    END,
    "lockedUntil" = NULL,
    "updatedAt" = NOW()
  WHERE
    "id" = ${input.deliveryId}
    AND "claimCount" = ${input.claimCount}
    AND "status" = 'IN_FLIGHT'
    AND "lockedUntil" > NOW()
  RETURNING "id";
`;

    // 4. If the fence rejected us, record a stale attempt.
    if (updated.length === 0) {
      const staleAttempt = await tx.deliveryAttempt.updateMany({
        where: {
          deliveryId: input.deliveryId,
          claimCount: input.claimCount,
          OR: [{ outcome: null }, { outcome: "ABANDONED" }],
        },
        data: {
          outcome: "STALE",
          durationMs: input.durationMs,
        },
      });

      if (staleAttempt.count > 1) {
        throw new Error(
          `Expected at most one attempt for delivery ${input.deliveryId}, claim ${input.claimCount}; found ${staleAttempt.count}`,
        );
      }

      return false;
    }

    // 5. The fence succeeded. Record the actual attempt outcome.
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
