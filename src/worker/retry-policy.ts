const BASE_DELAY_MS = 1_000;
const BACKOFF_CAP_MS = 60_000;
const MAX_SCHEDULING_HORIZON_MS = 24 * 60 * 60 * 1_000;

function parseRetryAfter(value: string | null, nowMs: number): number | null {
  if (value === null) return null;

  if (/^\d+$/.test(value)) {
    const seconds = Number(value);

    if (!Number.isFinite(seconds)) {
      return MAX_SCHEDULING_HORIZON_MS;
    }

    return Math.min(seconds * 1_000, MAX_SCHEDULING_HORIZON_MS);
  }

  // Or as an HTTP date.
  const timestamp = Date.parse(value);

  if (Number.isNaN(timestamp)) return null;

  return Math.min(Math.max(0, timestamp - nowMs), MAX_SCHEDULING_HORIZON_MS);
}

export function calculateRetryDelayMs(
  retryCount: number,
  retryAfter: string | null = null,
  nowMs = Date.now(),
  random = Math.random,
): number {
  if (!Number.isInteger(retryCount) || retryCount < 0) {
    throw new Error("retryCount must be a non-negative integer");
  }
  const upperBound = Math.min(BACKOFF_CAP_MS, BASE_DELAY_MS * 2 ** retryCount);
  const randomValue = random();

  if (randomValue < 0 || randomValue >= 1 || !Number.isFinite(randomValue)) {
    throw new Error("random must return a value between 0 and 1");
  }

  const jitterDelay = Math.floor(randomValue * (upperBound + 1));

  const serverDelay = parseRetryAfter(retryAfter, nowMs) ?? 0;

  // Retry-After is a minimum wait, subject to our 24-hour scheduling limit.
  return Math.min(
    Math.max(jitterDelay, serverDelay),
    MAX_SCHEDULING_HORIZON_MS,
  );
}
