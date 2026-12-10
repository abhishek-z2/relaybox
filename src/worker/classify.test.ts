import { describe, expect, it } from "vitest";
import { classifyDelivery } from "./classify.js";

describe("classifyDelivery", () => {
  it.each([200, 201, 204])("classifies HTTP %i as success", (status) => {
    expect(
      classifyDelivery({
        kind: "HTTP_RESPONSE",
        status,
        retryAfter: null,
      }),
    ).toEqual({
      kind: "SUCCESS",
      httpStatus: status,
    });
  });

  it.each([408, 429, 500, 502, 503])(
    "classifies HTTP %i as retryable",
    (status) => {
      const result = classifyDelivery({
        kind: "HTTP_RESPONSE",
        status,
        retryAfter: "120",
      });

      expect(result.kind).toBe("RETRYABLE_FAILURE");
    },
  );

  it("preserves Retry-After for HTTP 429", () => {
    const result = classifyDelivery({
      kind: "HTTP_RESPONSE",
      status: 429,
      retryAfter: "120",
    });

    expect(result).toMatchObject({
      kind: "RETRYABLE_FAILURE",
      httpStatus: 429,
      retryAfter: "120",
    });
  });

  it.each([300, 301, 400, 401, 404, 422])(
    "classifies HTTP %i as permanent",
    (status) => {
      const result = classifyDelivery({
        kind: "HTTP_RESPONSE",
        status,
        retryAfter: null,
      });

      expect(result.kind).toBe("PERMANENT_FAILURE");
    },
  );

  it("classifies network errors as retryable", () => {
    expect(
      classifyDelivery({
        kind: "NETWORK_ERROR",
        error: "fetch failed",
      }),
    ).toEqual({
      kind: "RETRYABLE_FAILURE",
      httpStatus: null,
      error: "fetch failed",
      retryAfter: null,
    });
  });
});
