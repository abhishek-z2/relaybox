import { prisma } from "../lib/prisma.js";

type FinishSuccessInput = {
  deliveryId: string;
  claimCount: number;
  httpStatus: number;
  durationMs: number;
};

export async function finishSuccess(
  input: FinishSuccessInput,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.$queryRaw<{ id: string }[]>`
 UPDATE "Delivery"
      SET
        "status" = 'SUCCEEDED',
        "lockedUntil" = NULL,
        "updatedAt" = NOW()
      WHERE
        "id" = ${input.deliveryId}
        AND "claimCount" = ${input.claimCount}
        AND "status" = 'IN_FLIGHT'
        AND "lockedUntil" > NOW()
      RETURNING "id";
`;
    if (updated.length === 0) {
      return false;
    }
    const attempt = await tx.deliveryAttempt.updateMany({
      where: {
        deliveryId: input.deliveryId,
        claimCount: input.claimCount,
        outcome: null,
      },
      data: {
        outcome: "SUCCESS",
        httpStatus: input.httpStatus,
        durationMs: input.durationMs,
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
