import type { DeliveryResult } from "./deliver.js";

export type DeliveryClassification =
  | {
      kind: "SUCCESS";
      httpStatus: number;
    }
  | {
      kind: "RETRYABLE_FAILURE";
      httpStatus: number | null;
      error: string;
      retryAfter: string | null;
    }
  | {
      kind: "PERMANENT_FAILURE";
      httpStatus: number;
      error: string;
    };

export function classifyDelivery(
  result: DeliveryResult,
): DeliveryClassification {
  if (result.kind === "NETWORK_ERROR") {
    return {
      kind: "RETRYABLE_FAILURE",
      httpStatus: null,
      error: result.error,
      retryAfter: null,
    };
  }
  const { status, retryAfter } = result;
  if (status >= 200 && status < 300) {
    return {
      kind: "SUCCESS",
      httpStatus: status,
    };
  }
  if (status === 408 || status === 429 || (status >= 500 && status < 600)) {
    return {
      kind: "RETRYABLE_FAILURE",
      httpStatus: status,
      error: `HTTP ${status}`,
      retryAfter: status === 429 ? retryAfter : null,
    };
  }
  if (status >= 300 && status < 500) {
    return {
      kind: "PERMANENT_FAILURE",
      httpStatus: status,
      error: `HTTP ${status}`,
    };
  }
  throw new Error(`Unexpected HTTP status: ${status}`);
}
