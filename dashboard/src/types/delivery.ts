export type DeliveryStatus = "PENDING" | "IN_FLIGHT" | "SUCCEEDED" | "DEAD";

export type AttemptOutcome =
  "SUCCESS" | "RETRYABLE_FAILURE" | "PERMANENT_FAILURE" | "STALE" | "ABANDONED";

export type DeliveryAttempt = {
  id: string;
  deliveryId: string;
  claimCount: number;
  outcome: AttemptOutcome | null;
  httpStatus: number | null;
  durationMs: number | null;
  error: string | null;
  createdAt: string;
};

export type Delivery = {
  id: string;
  eventId: string;
  endpointId: string;
  status: DeliveryStatus;
  retryCount: number;
  nextAttemptAt: string | null;
  claimCount: number;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
  deliveryAttempts: DeliveryAttempt[];
};

export type DeliveryDetailResponse = {
  delivery: Delivery;
};
