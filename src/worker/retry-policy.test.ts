import { describe, expect, it } from "vitest";
import { calculateRetryDelayMs } from "./retry-policy.js";

describe("calculateRetryDelayMs", () => {
  it("uses full jitter within the first retry's 1-second bound", () => {
    expect(calculateRetryDelayMs(0, null, Date.now(), () => 0)).toBe(0);

    expect(calculateRetryDelayMs(0, null, Date.now(), () => 0.999999)).toBe(
      1_000,
    );
  });

  it("increases the exponential backoff bound", () => {
    expect(calculateRetryDelayMs(1, null, Date.now(), () => 0.5)).toBe(1_000);

    expect(calculateRetryDelayMs(2, null, Date.now(), () => 0.5)).toBe(2_000);
  });

  it("never exceeds the 60-second backoff cap", () => {
    expect(calculateRetryDelayMs(10, null, Date.now(), () => 0.999999)).toBe(
      60_000,
    );
  });

  it("honours Retry-After expressed in seconds", () => {
    expect(calculateRetryDelayMs(0, "10", Date.now(), () => 0)).toBe(10_000);
  });

  it("honours Retry-After expressed as an HTTP date", () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const retryDate = new Date(now + 15_000).toUTCString();

    expect(calculateRetryDelayMs(0, retryDate, now, () => 0)).toBe(15_000);
  });

  it("does not use a past Retry-After date", () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const retryDate = new Date(now - 5_000).toUTCString();

    expect(calculateRetryDelayMs(0, retryDate, now, () => 0.5)).toBe(500);
  });

  it("ignores an invalid Retry-After value", () => {
    expect(calculateRetryDelayMs(0, "not-a-date", Date.now(), () => 0.5)).toBe(
      500,
    );
  });

  it("enforces the 24-hour scheduling horizon", () => {
    expect(calculateRetryDelayMs(0, "999999999", Date.now(), () => 0)).toBe(
      86_400_000,
    );
  });

  it("rejects invalid retry counts", () => {
    expect(() => calculateRetryDelayMs(-1)).toThrow();
    expect(() => calculateRetryDelayMs(1.5)).toThrow();
  });
});
